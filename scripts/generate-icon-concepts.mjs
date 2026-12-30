#!/usr/bin/env node
/**
 * Generates alternative BornFluent app-icon concepts + on-device mockups.
 *
 * Outputs (all under store-assets/icon-concepts/):
 *   icons/<id>-1024.png        full-bleed 1024×1024 opaque icons
 *   mockups/<id>-sheet.png     design sheet: icon, sizes, iPhone + Android home screens
 *   mockups/<id>-ios.png       iPhone home-screen mockup
 *   mockups/<id>-android.png   Android home-screen mockup
 *   overview.png               contact sheet of every concept
 *   index.html                 browsable gallery (open in a browser)
 *
 * Requirements: Playwright Chromium installed in app/node_modules.
 * Usage: node scripts/generate-icon-concepts.mjs
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const appDir = path.join(repoRoot, 'app');
const outDir = path.join(repoRoot, 'store-assets', 'icon-concepts');
const iconsDir = path.join(outDir, 'icons');
const mockupsDir = path.join(outDir, 'mockups');

const requireFromApp = createRequire(path.join(appDir, 'package.json'));
const { chromium } = requireFromApp('playwright');

const interFontPath = path.join(
  appDir,
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
);
const interFontBase64 = fs.readFileSync(interFontPath).toString('base64');
const FONT_CSS = `@font-face{font-family:'Inter';font-style:normal;font-weight:100 900;font-display:block;src:url(data:font/woff2;base64,${interFontBase64}) format('woff2');}`;

// ---------------------------------------------------------------------------
// Icon concepts (512×512 viewBox, full-bleed square, artwork inside safe zone)
// ---------------------------------------------------------------------------

const CONCEPTS = [
  {
    id: '01-coral-bubbles',
    name: 'Coral Bubbles — Refined',
    tagline: 'Evolution of the current mark',
    description:
      'Keeps the two speech-bubble idea (文 + A) but redraws it with cleaner geometry, softer shadows and a richer coral gradient. Warm, friendly, obviously a language app.',
    palette: ['#FF9B5E', '#F26A38', '#D8461E', '#FFF8ED', '#FFC94A'],
    fonts: 'Songti SC Black (文) · Inter Black (A)',
    svg: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#FF9B5E"/>
          <stop offset="0.55" stop-color="#F26A38"/>
          <stop offset="1" stop-color="#D8461E"/>
        </linearGradient>
        <radialGradient id="glow" cx="0.2" cy="0.1" r="0.9">
          <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.28"/>
          <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#FFE08A"/>
          <stop offset="1" stop-color="#FFBE3D"/>
        </linearGradient>
        <filter id="soft" x="-25%" y="-25%" width="150%" height="160%">
          <feDropShadow dx="0" dy="9" stdDeviation="9" flood-color="#8E2409" flood-opacity="0.28"/>
        </filter>
      </defs>
      <rect width="512" height="512" fill="url(#bg)"/>
      <rect width="512" height="512" fill="url(#glow)"/>
      <g filter="url(#soft)">
        <path d="M 150 88 H 296 C 334 88 364 118 364 156 V 238 C 364 276 334 306 296 306 H 208 L 134 356 L 152 306 H 150 C 112 306 84 276 84 238 V 156 C 84 118 112 88 150 88 Z" fill="#FFF8ED"/>
      </g>
      <text x="224" y="198" text-anchor="middle" dominant-baseline="central" font-family="'Songti SC','Noto Serif SC','STSong',serif" font-weight="900" font-size="142" fill="#E9552A">文</text>
      <g filter="url(#soft)">
        <path d="M 330 230 H 380 C 414 230 442 258 442 292 V 344 C 442 378 414 406 380 406 H 376 L 394 446 L 330 406 H 296 C 262 406 234 378 234 344 V 292 C 234 258 262 230 296 230 Z" fill="url(#gold)"/>
      </g>
      <text x="342" y="324" text-anchor="middle" dominant-baseline="central" font-family="'Inter',sans-serif" font-weight="900" font-size="126" fill="#8A2B10">A</text>
    `,
  },
  {
    id: '02-vermilion-seal',
    name: 'Vermilion Seal',
    tagline: 'Bold Chinese seal stamp',
    description:
      'A single oversized 文 in cream Songti Black inside a classic seal frame on vermilion. Extremely legible at 29 px, culturally rooted, and unlike any generic language-app icon.',
    palette: ['#C62F1B', '#9C1F10', '#FFF1DC', '#F6C453'],
    fonts: 'Songti SC Black (文)',
    svg: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#D23A22"/>
          <stop offset="0.6" stop-color="#B72915"/>
          <stop offset="1" stop-color="#8E1B0D"/>
        </linearGradient>
        <radialGradient id="glow" cx="0.24" cy="0.16" r="0.85">
          <stop offset="0" stop-color="#FFB18A" stop-opacity="0.3"/>
          <stop offset="1" stop-color="#FFB18A" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="512" height="512" fill="url(#bg)"/>
      <rect width="512" height="512" fill="url(#glow)"/>
      <rect x="52" y="52" width="408" height="408" rx="86" fill="none" stroke="#FFF1DC" stroke-width="17" opacity="0.96"/>
      <rect x="78" y="78" width="356" height="356" rx="64" fill="none" stroke="#F6C453" stroke-width="4" opacity="0.55"/>
      <text x="256" y="250" text-anchor="middle" dominant-baseline="central" font-family="'Songti SC','Noto Serif SC','STSong',serif" font-weight="900" font-size="252" fill="#FFF3E0">文</text>
      <circle cx="256" cy="404" r="11" fill="#F6C453"/>
    `,
  },
  {
    id: '03-midnight-bf',
    name: 'Midnight BF Monogram',
    tagline: 'Premium editorial serif',
    description:
      'A high-contrast Didot “BF” monogram in ivory and gold on near-black. Language-neutral, luxury-editorial feel, reads like a premium reading/learning brand.',
    palette: ['#17141C', '#0A080D', '#FFF6E9', '#F3C55B', '#F26A38'],
    fonts: 'Didot Bold (BF)',
    svg: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#211C28"/>
          <stop offset="0.55" stop-color="#131018"/>
          <stop offset="1" stop-color="#08070B"/>
        </linearGradient>
        <radialGradient id="glow" cx="0.3" cy="0.16" r="0.8">
          <stop offset="0" stop-color="#6B4B78" stop-opacity="0.38"/>
          <stop offset="1" stop-color="#6B4B78" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#F9DD9A"/>
          <stop offset="1" stop-color="#E2AE43"/>
        </linearGradient>
      </defs>
      <rect width="512" height="512" fill="url(#bg)"/>
      <rect width="512" height="512" fill="url(#glow)"/>
      <rect x="36" y="36" width="440" height="440" rx="96" fill="none" stroke="url(#gold)" stroke-width="3" opacity="0.38"/>
      <text x="256" y="310" text-anchor="middle" font-family="'Didot','Bodoni 72','New York',Georgia,serif" font-weight="700" font-size="244" letter-spacing="-12"><tspan fill="#FFF6E9">B</tspan><tspan fill="url(#gold)">F</tspan></text>
    `,
  },
  {
    id: '04-teal-wave',
    name: 'Teal Audio Bubble',
    tagline: 'Voice-note waveform mark',
    description:
      'A cream speech bubble with an audio waveform on deep pine green. Puts listening/audio first and feels calm, modern, and distinct from flashcard-app orange.',
    palette: ['#0E4F45', '#0A3B36', '#FFF7E6', '#0D4A41', '#F4C552'],
    fonts: 'No text — pure geometry',
    svg: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#14604F"/>
          <stop offset="0.55" stop-color="#0B4239"/>
          <stop offset="1" stop-color="#072B27"/>
        </linearGradient>
        <radialGradient id="glow" cx="0.22" cy="0.12" r="0.85">
          <stop offset="0" stop-color="#7CFFD9" stop-opacity="0.22"/>
          <stop offset="1" stop-color="#7CFFD9" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#FFE08A"/>
          <stop offset="1" stop-color="#F4BE47"/>
        </linearGradient>
        <filter id="soft" x="-25%" y="-25%" width="150%" height="160%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#021815" flood-opacity="0.4"/>
        </filter>
      </defs>
      <rect width="512" height="512" fill="url(#bg)"/>
      <rect width="512" height="512" fill="url(#glow)"/>
      <g filter="url(#soft)">
        <path d="M 170 98 H 342 C 390 98 428 136 428 184 V 292 C 428 340 390 378 342 378 H 216 L 128 438 L 150 378 H 170 C 122 378 84 340 84 292 V 184 C 84 136 122 98 170 98 Z" fill="#FFF7E6"/>
      </g>
      <g>
        <rect x="170" y="208" width="24" height="76" rx="12" fill="#0D4A41"/>
        <rect x="206" y="184" width="24" height="124" rx="12" fill="#0D4A41"/>
        <rect x="242" y="158" width="24" height="176" rx="12" fill="url(#gold)"/>
        <rect x="278" y="190" width="24" height="112" rx="12" fill="#0D4A41"/>
        <rect x="314" y="216" width="24" height="60" rx="12" fill="#0D4A41"/>
      </g>
    `,
  },
  {
    id: '05-azure-badge',
    name: 'Azure 文 + A Badge',
    tagline: 'Modern translation-app blue',
    description:
      'Bold sans-serif 文 in cream with a golden A badge on vivid azure. Crisp, contemporary, and immediately readable as a translate/learn tool.',
    palette: ['#2F73FF', '#1A4CDB', '#1238B8', '#FFF9EE', '#FFC94A'],
    fonts: 'PingFang SC Heavy (文) · Inter Black (A)',
    svg: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#3B80FF"/>
          <stop offset="0.55" stop-color="#1D52DF"/>
          <stop offset="1" stop-color="#1134A8"/>
        </linearGradient>
        <radialGradient id="glow" cx="0.2" cy="0.1" r="0.9">
          <stop offset="0" stop-color="#A9C8FF" stop-opacity="0.4"/>
          <stop offset="1" stop-color="#A9C8FF" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#FFE08A"/>
          <stop offset="1" stop-color="#FFC33F"/>
        </linearGradient>
        <filter id="soft" x="-25%" y="-25%" width="150%" height="160%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#081B5E" flood-opacity="0.35"/>
        </filter>
      </defs>
      <rect width="512" height="512" fill="url(#bg)"/>
      <rect width="512" height="512" fill="url(#glow)"/>
      <text x="228" y="226" text-anchor="middle" dominant-baseline="central" font-family="'PingFang SC','Noto Sans SC','Heiti SC',sans-serif" font-weight="900" font-size="246" fill="#FFF9EE">文</text>
      <g filter="url(#soft)">
        <circle cx="356" cy="356" r="74" fill="url(#gold)" stroke="#1238B8" stroke-width="10"/>
      </g>
      <text x="356" y="352" text-anchor="middle" dominant-baseline="central" font-family="'Inter',sans-serif" font-weight="900" font-size="92" fill="#16306E">A</text>
    `,
  },
  {
    id: '06-plum-pages',
    name: 'Plum Open Book',
    tagline: 'Reading-first geometric mark',
    description:
      'An abstract open book in cream and coral with a gold bookmark on plum. No glyphs at all — reads as “reading” at any size and leans into the graded-reader identity.',
    palette: ['#5E1A4C', '#3A0E30', '#FFF6E8', '#F0784A', '#F6C453'],
    fonts: 'No text — pure geometry',
    svg: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#6A1F57"/>
          <stop offset="0.55" stop-color="#3E1034"/>
          <stop offset="1" stop-color="#23071C"/>
        </linearGradient>
        <radialGradient id="glow" cx="0.24" cy="0.14" r="0.85">
          <stop offset="0" stop-color="#FF8FC8" stop-opacity="0.24"/>
          <stop offset="1" stop-color="#FF8FC8" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="coral" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#FFA477"/>
          <stop offset="1" stop-color="#EE6A3A"/>
        </linearGradient>
        <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#FFE08A"/>
          <stop offset="1" stop-color="#F2B93E"/>
        </linearGradient>
        <filter id="soft" x="-25%" y="-25%" width="150%" height="160%">
          <feDropShadow dx="0" dy="12" stdDeviation="12" flood-color="#12020D" flood-opacity="0.4"/>
        </filter>
      </defs>
      <rect width="512" height="512" fill="url(#bg)"/>
      <rect width="512" height="512" fill="url(#glow)"/>
      <g filter="url(#soft)">
        <path d="M 250 190 C 214 160 164 150 110 160 C 98 162 90 172 90 184 V 342 C 90 356 102 366 116 364 C 168 354 214 364 250 392 Z" fill="#FFF6E8"/>
        <path d="M 262 190 C 298 160 348 150 402 160 C 414 162 422 172 422 184 V 342 C 422 356 410 366 396 364 C 344 354 298 364 262 392 Z" fill="url(#coral)"/>
      </g>
      <g fill="#5E1A4C" opacity="0.24">
        <rect x="132" y="204" width="88" height="12" rx="6"/>
        <rect x="132" y="236" width="72" height="12" rx="6"/>
        <rect x="132" y="268" width="84" height="12" rx="6"/>
      </g>
      <g fill="#5E1A4C" opacity="0.3">
        <rect x="292" y="204" width="88" height="12" rx="6"/>
        <rect x="292" y="236" width="72" height="12" rx="6"/>
        <rect x="292" y="268" width="84" height="12" rx="6"/>
      </g>
      <path d="M 256 148 L 286 148 L 286 318 L 256 292 L 226 318 L 226 148 Z" fill="url(#gold)"/>
      <path d="M 256 148 L 286 148 L 286 318 L 256 292 Z" fill="#000000" opacity="0.1"/>
    `,
  },
  {
    id: '07-cream-paper',
    name: 'Paper & Ink',
    tagline: 'Light editorial icon',
    description:
      'Ink-black Songti 文 on warm paper with a coral A speech bubble. Stands out on dark home screens, feels literary and premium, ties directly to the app’s soft-white theme.',
    palette: ['#FFF8EC', '#F6E6CE', '#1D1917', '#ED5A2E', '#FFD06A'],
    fonts: 'Songti SC Black (文) · Inter Black (A)',
    svg: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#FFFAF0"/>
          <stop offset="0.6" stop-color="#FAEDD8"/>
          <stop offset="1" stop-color="#F0DCC0"/>
        </linearGradient>
        <radialGradient id="glow" cx="0.25" cy="0.1" r="0.9">
          <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.9"/>
          <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="coral" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#FF8A5C"/>
          <stop offset="1" stop-color="#E64D22"/>
        </linearGradient>
        <filter id="soft" x="-25%" y="-25%" width="150%" height="160%">
          <feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#7A3A15" flood-opacity="0.24"/>
        </filter>
      </defs>
      <rect width="512" height="512" fill="url(#bg)"/>
      <rect width="512" height="512" fill="url(#glow)"/>
      <text x="214" y="230" text-anchor="middle" dominant-baseline="central" font-family="'Songti SC','Noto Serif SC','STSong',serif" font-weight="900" font-size="240" fill="#1D1917">文</text>
      <g filter="url(#soft)">
        <path d="M 326 274 H 376 C 402 274 424 296 424 322 V 358 C 424 384 402 406 376 406 H 368 L 390 440 L 334 406 H 276 C 250 406 228 384 228 358 V 322 C 228 296 250 274 276 274 Z" fill="url(#coral)"/>
      </g>
      <text x="326" y="338" text-anchor="middle" dominant-baseline="central" font-family="'Inter',sans-serif" font-weight="900" font-size="94" fill="#FFF8EC">A</text>
    `,
  },
  {
    id: '08-navy-gold',
    name: 'Navy & Gold Bubbles',
    tagline: 'Cool colourway of the bubble mark',
    description:
      'Same two-language bubble concept in midnight navy and gold, with the 文 bubble as a circle. More serious/study-oriented than coral while staying playful.',
    palette: ['#1B316B', '#0C1A3E', '#F5F3FF', '#FFD05E', '#E8A92E'],
    fonts: 'Songti SC Black (文) · Inter Black (A)',
    svg: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#254188"/>
          <stop offset="0.55" stop-color="#102253"/>
          <stop offset="1" stop-color="#070F26"/>
        </linearGradient>
        <radialGradient id="glow" cx="0.2" cy="0.1" r="0.9">
          <stop offset="0" stop-color="#8FB4FF" stop-opacity="0.28"/>
          <stop offset="1" stop-color="#8FB4FF" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#FFE08A"/>
          <stop offset="1" stop-color="#F0B437"/>
        </linearGradient>
        <filter id="soft" x="-25%" y="-25%" width="150%" height="160%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#02081A" flood-opacity="0.45"/>
        </filter>
      </defs>
      <rect width="512" height="512" fill="url(#bg)"/>
      <rect width="512" height="512" fill="url(#glow)"/>
      <g filter="url(#soft)">
        <path d="M 200 78 C 270 78 326 134 326 204 C 326 274 270 330 200 330 C 184 330 168 327 154 321 L 104 356 L 118 304 C 94 278 78 243 78 204 C 78 134 130 78 200 78 Z" fill="#F5F3FF"/>
      </g>
      <text x="198" y="200" text-anchor="middle" dominant-baseline="central" font-family="'Songti SC','Noto Serif SC','STSong',serif" font-weight="900" font-size="140" fill="#1B316B">文</text>
      <g filter="url(#soft)">
        <path d="M 330 238 H 382 C 412 238 436 262 436 292 V 342 C 436 372 412 396 382 396 H 376 L 392 436 L 332 396 H 296 C 266 396 242 372 242 342 V 292 C 242 262 266 238 296 238 Z" fill="url(#gold)"/>
      </g>
      <text x="340" y="314" text-anchor="middle" dominant-baseline="central" font-family="'Inter',sans-serif" font-weight="900" font-size="112" fill="#13265A">A</text>
    `,
  },
];

// ---------------------------------------------------------------------------
// Reusable mockup pieces
// ---------------------------------------------------------------------------

const APP_ICONS = {
  messages: `<svg viewBox="0 0 60 60"><defs><linearGradient id="g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#1FCB4F"/><stop offset="1" stop-color="#5BF07A"/></linearGradient></defs><rect width="60" height="60" fill="url(#g)"/><path d="M 16 17 h 28 a 9 9 0 0 1 9 9 v 9 a 9 9 0 0 1 -9 9 h -12 l -9 8 l 2 -8 h -9 a 9 9 0 0 1 -9 -9 v -9 a 9 9 0 0 1 9 -9 z" fill="#fff"/></svg>`,
  camera: `<svg viewBox="0 0 60 60"><rect width="60" height="60" fill="#8E8E93"/><rect x="11" y="19" width="38" height="26" rx="6" fill="#fff" opacity="0.92"/><circle cx="30" cy="32" r="8" fill="#6C6C70"/><circle cx="30" cy="32" r="4.5" fill="#B9B9BE"/><rect x="38" y="22" width="6" height="3" rx="1.5" fill="#6C6C70"/></svg>`,
  photos: `<svg viewBox="0 0 60 60"><rect width="60" height="60" fill="#fff"/><g transform="translate(30 30)"><circle cx="0" cy="-12" r="8" fill="#F7C531"/><circle cx="11" cy="-4" r="8" fill="#F58B2A"/><circle cx="8" cy="10" r="8" fill="#E8505B"/><circle cx="-8" cy="10" r="8" fill="#8B5AD6"/><circle cx="-11" cy="-4" r="8" fill="#3B8FE8"/><circle cx="0" cy="0" r="5" fill="#fff"/></g></svg>`,
  music: `<svg viewBox="0 0 60 60"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF6A82"/><stop offset="1" stop-color="#FA2D48"/></linearGradient></defs><rect width="60" height="60" fill="url(#g)"/><path d="M 38 14 v 22 a 8 8 0 1 1 -5 -7.4 V 20 l -13 4 v 18 a 8 8 0 1 1 -5 -7.4 V 20 l 23 -6 z" fill="#fff"/></svg>`,
  maps: `<svg viewBox="0 0 60 60"><rect width="60" height="60" fill="#E8F2EA"/><path d="M 0 42 C 14 30 22 44 38 34 C 46 29 54 31 60 28 V 60 H 0 Z" fill="#B6DCC0"/><path d="M 0 48 C 18 38 34 52 60 40 V 60 H 0 Z" fill="#86C79B"/><path d="M 30 12 c -8 0 -14 6 -14 14 c 0 10 14 22 14 22 s 14 -12 14 -22 c 0 -8 -6 -14 -14 -14 z" fill="#F0524E"/><circle cx="30" cy="26" r="5" fill="#fff"/><path d="M 0 8 H 60" stroke="#9CC6F5" stroke-width="7"/></svg>`,
  calendar: `<svg viewBox="0 0 60 60"><rect width="60" height="60" fill="#fff"/><rect width="60" height="17" fill="#F0524E"/><text x="30" y="13" text-anchor="middle" font-family="Inter,sans-serif" font-weight="700" font-size="10.5" fill="#fff">MON</text><text x="30" y="47" text-anchor="middle" font-family="Inter,sans-serif" font-weight="700" font-size="30" fill="#1C1C1E">14</text></svg>`,
  notes: `<svg viewBox="0 0 60 60"><rect width="60" height="60" fill="#FFFDF5"/><rect width="60" height="17" fill="#FFD84D"/><g stroke="#D8D4C4" stroke-width="3" stroke-linecap="round"><path d="M 13 29 H 47"/><path d="M 13 39 H 47"/><path d="M 13 49 H 36"/></g></svg>`,
  settings: `<svg viewBox="0 0 60 60"><rect width="60" height="60" fill="#B8BCC4"/><g transform="translate(30 30)"><circle r="14" fill="none" stroke="#5E636E" stroke-width="6"/><g stroke="#5E636E" stroke-width="6" stroke-linecap="round"><path d="M 0 -19 V -14"/><path d="M 0 19 V 14"/><path d="M -19 0 H -14"/><path d="M 19 0 H 14"/><path d="M -13.5 -13.5 L -10 -10"/><path d="M 13.5 13.5 L 10 10"/><path d="M 13.5 -13.5 L 10 -10"/><path d="M -13.5 13.5 L -10 10"/></g><circle r="5" fill="#5E636E"/></g></svg>`,
  weather: `<svg viewBox="0 0 60 60"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3B9BFF"/><stop offset="1" stop-color="#1E5FD6"/></linearGradient></defs><rect width="60" height="60" fill="url(#g)"/><circle cx="30" cy="28" r="12" fill="#FFD84D"/><path d="M 21 42 a 7 7 0 0 1 2 -13.6 a 10 10 0 0 1 19 2.6 a 5.5 5.5 0 0 1 -0.5 11 z" fill="#fff"/></svg>`,
  clock: `<svg viewBox="0 0 60 60"><rect width="60" height="60" fill="#1C1C1E"/><circle cx="30" cy="30" r="18" fill="#fff"/><path d="M 30 30 V 18 M 30 30 L 39 35" stroke="#1C1C1E" stroke-width="3.5" stroke-linecap="round"/><circle cx="30" cy="30" r="2.5" fill="#F0524E"/></svg>`,
  files: `<svg viewBox="0 0 60 60"><rect width="60" height="60" fill="#F5F5F7"/><path d="M 14 16 h 13 l 5 6 h 14 a 4 4 0 0 1 4 4 v 18 a 4 4 0 0 1 -4 4 h -32 a 4 4 0 0 1 -4 -4 v -24 a 4 4 0 0 1 4 -4 z" fill="#4B9BFF"/></svg>`,
  compass: `<svg viewBox="0 0 60 60"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#57C6FF"/><stop offset="1" stop-color="#1D77E8"/></linearGradient></defs><rect width="60" height="60" fill="url(#g)"/><circle cx="30" cy="30" r="20" fill="#fff" opacity="0.16"/><path d="M 40 20 L 34 34 L 20 40 L 26 26 Z" fill="#fff"/><path d="M 40 20 L 34 34 L 26 26 Z" fill="#F0524E"/></svg>`,
  mail: `<svg viewBox="0 0 60 60"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4FA9FF"/><stop offset="1" stop-color="#1F6FE8"/></linearGradient></defs><rect width="60" height="60" fill="url(#g)"/><rect x="12" y="19" width="36" height="24" rx="5" fill="#fff"/><path d="M 13 22 L 30 34 L 47 22" fill="none" stroke="#3E8DF0" stroke-width="3" stroke-linejoin="round"/></svg>`,
};

const APP_ICON_MAP = {
  messages: 'messages',
  camera: 'camera',
  photos: 'photos',
  music: 'music',
  maps: 'maps',
  calendar: 'calendar',
  notes: 'notes',
  settings: 'settings',
  weather: 'weather',
  clock: 'clock',
  files: 'files',
  compass: 'compass',
  mail: 'mail',
};

function appIcon(key, size = 60, radius = size * 0.225, mask = 'squircle') {
  const glyph = APP_ICONS[APP_ICON_MAP[key]];
  return `<div class="app-icon" style="width:${size}px;height:${size}px;border-radius:${mask === 'circle' ? '50%' : radius}px">${glyph}</div>`;
}

function bornIconHtml(iconDataUrl, size, mask = 'squircle') {
  return `<div class="app-icon born" style="width:${size}px;height:${size}px;border-radius:${mask === 'circle' ? '50%' : size * 0.225}px"><img src="${iconDataUrl}" alt=""></div>`;
}

function iosHomeScreen(iconDataUrl) {
  const iconKeys = [
    'messages', 'camera', 'photos', 'maps',
    'weather', 'notes', 'clock', 'settings',
    'calendar', 'files', 'compass', 'mail',
  ];
  const labels = ['Messages', 'Camera', 'Photos', 'Maps', 'Weather', 'Notes', 'Clock', 'Settings', 'Calendar', 'Files', 'Compass', 'Mail'];
  const grid = iconKeys
    .flatMap((key, i) => {
      // Put BornFluent first, then shift the rest by one.
      if (i === 0) {
        return [
          `<div class="app"><div class="icon-wrap">${bornIconHtml(iconDataUrl, 60)}</div><div class="label">BornFluent</div></div>`,
        ];
      }
      return [];
    });
  // Build 3 rows of 4: row 1 = BornFluent + first 3, subsequent rows fill remaining 9.
  const remaining = iconKeys.slice(0, 12).map((key, i) => ({ key, label: labels[i] }));
  const cells = [
    `<div class="app"><div class="icon-wrap">${bornIconHtml(iconDataUrl, 60)}</div><div class="label">BornFluent</div></div>`,
    ...remaining.slice(0, 3).map(
      (a) => `<div class="app"><div class="icon-wrap">${appIcon(a.key, 60)}</div><div class="label">${a.label}</div></div>`,
    ),
    ...remaining.slice(3, 7).map(
      (a) => `<div class="app"><div class="icon-wrap">${appIcon(a.key, 60)}</div><div class="label">${a.label}</div></div>`,
    ),
    ...remaining.slice(7, 11).map(
      (a) => `<div class="app"><div class="icon-wrap">${appIcon(a.key, 60)}</div><div class="label">${a.label}</div></div>`,
    ),
  ];

  const dock = ['messages', 'mail', 'music', 'settings']
    .map((key) => appIcon(key, 60))
    .join('');

  return `<div class="phone ios">
    <div class="screen ios-bg">
      <div class="status-bar ios-status">
        <span class="time">9:41</span>
        <div class="island"></div>
        <span class="status-icons">${signalSvg('#fff')}${wifiSvg('#fff')}${batterySvg('#fff')}</span>
      </div>
      <div class="app-grid">${cells.join('')}</div>
      <div class="dock-wrap"><div class="dock">${dock}</div></div>
      <div class="home-indicator light"></div>
    </div>
  </div>`;
}

function androidHomeScreen(iconDataUrl) {
  const iconKeys = ['messages', 'camera', 'photos', 'maps', 'weather', 'notes', 'clock', 'settings', 'calendar', 'files', 'compass', 'mail'];
  const labels = ['Messages', 'Camera', 'Photos', 'Maps', 'Weather', 'Notes', 'Clock', 'Settings', 'Calendar', 'Files', 'Compass', 'Mail'];
  const cells = [
    `<div class="app"><div class="icon-wrap">${bornIconHtml(iconDataUrl, 58, 'circle')}</div><div class="label">BornFluent</div></div>`,
    ...iconKeys.slice(0, 11).map(
      (key, i) => `<div class="app"><div class="icon-wrap">${appIcon(key, 58, 29, 'circle')}</div><div class="label">${labels[i]}</div></div>`,
    ),
  ];
  const dock = ['messages', 'mail', 'music', 'settings']
    .map((key) => appIcon(key, 56, 28, 'circle'))
    .join('');

  return `<div class="phone android">
    <div class="screen android-bg">
      <div class="status-bar android-status">
        <span class="time">9:41</span>
        <span class="status-icons">${signalSvg('#fff')}${wifiSvg('#fff')}${batterySvg('#fff')}</span>
      </div>
      <div class="android-at-a-glance">
        <div class="aag-time">9:41</div>
        <div class="aag-date">Mon, Dec 14 · 12°</div>
      </div>
      <div class="android-search"><span class="g-dot">G</span><span>Search</span></div>
      <div class="app-grid android-grid">${cells.join('')}</div>
      <div class="dock-wrap"><div class="dock android-dock">${dock}</div></div>
      <div class="home-indicator light"></div>
    </div>
  </div>`;
}

function signalSvg(color) {
  return `<svg width="17" height="11" viewBox="0 0 17 11" fill="${color}"><rect x="0" y="7" width="3" height="4" rx="1"/><rect x="4.5" y="5" width="3" height="6" rx="1"/><rect x="9" y="2.5" width="3" height="8.5" rx="1"/><rect x="13.5" y="0" width="3" height="11" rx="1"/></svg>`;
}
function wifiSvg(color) {
  return `<svg width="15" height="11" viewBox="0 0 15 11" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"><path d="M 1 4 C 4.5 1 10.5 1 14 4"/><path d="M 3.5 6.8 C 5.6 4.8 9.4 4.8 11.5 6.8"/><circle cx="7.5" cy="9.5" r="1.2" fill="${color}" stroke="none"/></svg>`;
}
function batterySvg(color) {
  return `<svg width="25" height="12" viewBox="0 0 25 12"><rect x="0.5" y="0.5" width="21" height="11" rx="3.2" fill="none" stroke="${color}" opacity="0.45"/><rect x="2" y="2" width="16" height="8" rx="1.8" fill="${color}"/><rect x="22.5" y="3.7" width="2" height="4.6" rx="1" fill="${color}" opacity="0.5"/></svg>`;
}

const PHONE_CSS = `
  .phone{position:relative;background:#0b0b0d;border-radius:56px;padding:10px;box-shadow:0 30px 70px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.14);}
  .phone.android{border-radius:46px;padding:9px;box-shadow:0 30px 70px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.14);}
  .phone .screen{position:relative;width:390px;height:844px;border-radius:47px;overflow:hidden;font-family:'Inter',-apple-system,BlinkMacSystemFont,sans-serif;color:#fff;}
  .phone.android .screen{width:400px;height:860px;border-radius:38px;}
  .ios-bg{background:
    radial-gradient(280px 280px at 18% 12%, rgba(255,145,196,.85), transparent 62%),
    radial-gradient(320px 320px at 86% 24%, rgba(124,112,255,.9), transparent 64%),
    radial-gradient(300px 320px at 30% 78%, rgba(255,176,112,.8), transparent 66%),
    radial-gradient(320px 320px at 80% 88%, rgba(96,214,255,.7), transparent 64%),
    linear-gradient(160deg,#2e2352 0%,#1a1635 48%,#120f24 100%);}
  .android-bg{background:
    radial-gradient(300px 300px at 12% 8%, rgba(255,196,102,.8), transparent 62%),
    radial-gradient(340px 340px at 88% 18%, rgba(255,116,140,.75), transparent 64%),
    radial-gradient(340px 340px at 22% 86%, rgba(104,222,188,.72), transparent 64%),
    linear-gradient(160deg,#1c2a3f 0%,#101a2b 55%,#0a111d 100%);}
  .status-bar{position:absolute;top:0;left:0;right:0;display:flex;align-items:center;justify-content:space-between;padding:17px 26px 0;height:54px;z-index:5;}
  .ios-status .time{font-size:16px;font-weight:650;letter-spacing:.2px;}
  .ios-status .island{position:absolute;left:50%;top:11px;transform:translateX(-50%);width:118px;height:34px;border-radius:20px;background:#050506;}
  .status-icons{display:flex;align-items:center;gap:6px;margin-top:2px;}
  .app-grid{position:absolute;left:0;right:0;top:82px;display:grid;grid-template-columns:repeat(4,1fr);row-gap:22px;padding:0 26px;}
  .phone.android .app-grid{top:204px;padding:0 20px;row-gap:18px;}
  .app{display:flex;flex-direction:column;align-items:center;gap:6px;}
  .icon-wrap{filter:drop-shadow(0 8px 12px rgba(0,0,0,.32));}
  .app-icon{overflow:hidden;display:block;}
  .app-icon svg{display:block;width:100%;height:100%;}
  .app-icon.born img{display:block;width:100%;height:100%;object-fit:cover;}
  .label{font-size:11.5px;font-weight:500;color:#fff;text-shadow:0 1px 4px rgba(0,0,0,.5);letter-spacing:.1px;white-space:nowrap;}
  .phone.android .label{font-size:11px;font-weight:450;}
  .dock-wrap{position:absolute;left:20px;right:20px;bottom:34px;display:flex;justify-content:center;}
  .dock{display:flex;align-items:center;justify-content:space-around;width:100%;height:86px;padding:0 14px;border-radius:30px;background:rgba(255,255,255,.18);backdrop-filter:blur(18px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);}
  .phone.android .dock-wrap{left:16px;right:16px;bottom:40px;}
  .phone.android .dock{height:82px;border-radius:40px;background:rgba(255,255,255,.16);}
  .home-indicator{position:absolute;left:50%;bottom:9px;transform:translateX(-50%);width:132px;height:5px;border-radius:4px;background:rgba(255,255,255,.8);}
  .phone.android .home-indicator{width:118px;bottom:11px;}
  .android-status{padding:16px 22px 0;}
  .android-status .time{font-size:15px;font-weight:600;}
  .android-at-a-glance{position:absolute;top:62px;left:0;right:0;text-align:center;}
  .aag-time{font-size:46px;font-weight:300;letter-spacing:-1.5px;line-height:1;}
  .aag-date{font-size:13px;font-weight:500;opacity:.9;margin-top:4px;}
  .android-search{position:absolute;top:154px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:10px;height:44px;width:300px;padding:0 18px;border-radius:24px;background:rgba(255,255,255,.92);color:#3c4043;font-size:14px;font-weight:500;box-shadow:0 8px 18px rgba(0,0,0,.22);}
  .g-dot{font-weight:800;font-size:16px;background:linear-gradient(135deg,#4285f4,#34a853,#fbbc05,#ea4335);-webkit-background-clip:text;background-clip:text;color:transparent;}
`;

function maskedIconHtml(iconDataUrl, size, radiusPct = 22.5, extraStyle = '') {
  return `<img src="${iconDataUrl}" style="width:${size}px;height:${size}px;border-radius:${radiusPct}%;display:block;object-fit:cover;${extraStyle}">`;
}

function sheetHtml(concept, iconDataUrl, index) {
  const palette = concept.palette
    .map((hex) => `<span class="swatch" style="background:${hex}" title="${hex}"></span>`)
    .join('');
  const sizes = [120, 80, 60, 40, 29, 20]
    .map(
      (s) =>
        `<div class="size-item">${maskedIconHtml(iconDataUrl, s)}<span>${s}px</span></div>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${FONT_CSS}
    *{margin:0;padding:0;box-sizing:border-box}
    body{width:1480px;height:1000px;background:
      radial-gradient(900px 700px at 82% 12%, rgba(255,120,70,.14), transparent 65%),
      radial-gradient(700px 600px at 8% 95%, rgba(120,104,255,.13), transparent 65%),
      #121014;
      color:#f7f1e7;font-family:'Inter',sans-serif;overflow:hidden;}
    .sheet{width:1480px;height:1000px;padding:44px 48px 40px;display:flex;gap:34px;}
    .left{width:470px;flex:0 0 470px;display:flex;flex-direction:column;}
    .eyebrow{font-size:13px;letter-spacing:2.4px;text-transform:uppercase;font-weight:700;color:#ff9b6a;margin-bottom:16px;}
    .name{font-family:'Iowan Old Style','Palatino Linotype',Palatino,Georgia,serif;font-size:52px;line-height:1.03;letter-spacing:-1.8px;font-weight:600;}
    .tagline{margin-top:12px;font-size:18px;font-weight:600;color:#ffc49e;}
    .desc{margin-top:20px;font-size:16.5px;line-height:1.55;color:rgba(247,241,231,.76);}
    .meta{margin-top:26px;display:flex;flex-direction:column;gap:14px;}
    .meta-row{display:flex;gap:12px;align-items:center;font-size:13.5px;color:rgba(247,241,231,.65);}
    .meta-label{font-size:11px;letter-spacing:1.6px;text-transform:uppercase;font-weight:700;color:rgba(247,241,231,.42);width:70px;}
    .swatches{display:flex;gap:8px;}
    .swatch{width:24px;height:24px;border-radius:8px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25);}
    .context{margin-top:28px;display:flex;gap:14px;}
    .ctx-card{flex:1;height:132px;border-radius:20px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;font-size:12.5px;font-weight:650;letter-spacing:-0.1px;}
    .ctx-light{background:#fff8fb;color:#2f2530;box-shadow:0 12px 26px rgba(0,0,0,.3);}
    .ctx-dark{background:#1d1817;color:#f7f1e7;box-shadow:inset 0 0 0 1px rgba(255,255,255,.09), 0 12px 26px rgba(0,0,0,.3);}
    .ctx-label{position:absolute;margin-top:-104px;font-size:9.5px;letter-spacing:1.4px;text-transform:uppercase;font-weight:700;opacity:.42;}
    .hero{margin-top:auto;display:flex;align-items:flex-end;gap:28px;}
    .hero-icon{filter:drop-shadow(0 30px 40px rgba(0,0,0,.5));}
    .sizes{display:flex;flex-direction:column;gap:14px;padding-bottom:6px;}
    .sizes-row{display:flex;align-items:flex-end;gap:14px;}
    .size-item{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:10px;color:rgba(247,241,231,.42);}
    .size-item img{box-shadow:0 6px 12px rgba(0,0,0,.35);}
    .phones{flex:1;display:flex;align-items:center;justify-content:center;gap:36px;}
    .phone-column{display:flex;flex-direction:column;align-items:center;gap:14px;}
    .phone-caption{font-size:12px;letter-spacing:1.8px;text-transform:uppercase;font-weight:700;color:rgba(247,241,231,.45);}
    .phone-scale{transform:scale(.86);transform-origin:top center;}
    .phone-slot{width:352px;height:752px;display:flex;align-items:flex-start;justify-content:center;}
    .phone-slot.android-slot{width:360px;}
    ${PHONE_CSS}
  </style></head><body>
    <div class="sheet">
      <div class="left">
        <div class="eyebrow">Concept ${String(index + 1).padStart(2, '0')} / ${String(CONCEPTS.length).padStart(2, '0')}</div>
        <div class="name">${concept.name}</div>
        <div class="tagline">${concept.tagline}</div>
        <div class="desc">${concept.description}</div>
        <div class="meta">
          <div class="meta-row"><span class="meta-label">Palette</span><span class="swatches">${palette}</span></div>
          <div class="meta-row"><span class="meta-label">Type</span><span>${concept.fonts}</span></div>
        </div>
        <div class="context">
          <div class="ctx-card ctx-light"><span class="ctx-label">Light UI</span>${maskedIconHtml(iconDataUrl, 58)}<span>BornFluent</span></div>
          <div class="ctx-card ctx-dark"><span class="ctx-label">Dark UI</span>${maskedIconHtml(iconDataUrl, 58)}<span>BornFluent</span></div>
        </div>
        <div class="hero">
          <div class="hero-icon">${maskedIconHtml(iconDataUrl, 190)}</div>
          <div class="sizes">
            <div class="sizes-row">${sizes}</div>
          </div>
        </div>
      </div>
      <div class="phones">
        <div class="phone-column">
          <div class="phone-slot"><div class="phone-scale">${iosHomeScreen(iconDataUrl)}</div></div>
          <div class="phone-caption">iPhone · iOS home screen</div>
        </div>
        <div class="phone-column">
          <div class="phone-slot android-slot"><div class="phone-scale">${androidHomeScreen(iconDataUrl)}</div></div>
          <div class="phone-caption">Android · Material home screen</div>
        </div>
      </div>
    </div>
  </body></html>`;
}

function overviewHtml(items) {
  const cards = items
    .map(({ concept, iconDataUrl }, i) => {
      const palette = concept.palette
        .map((hex) => `<span class="swatch" style="background:${hex}"></span>`)
        .join('');
      const small = [64, 44, 32, 24]
        .map((s) => maskedIconHtml(iconDataUrl, s))
        .join('');
      return `<div class="card">
        <div class="card-top"><span class="num">${String(i + 1).padStart(2, '0')}</span><span class="pals">${palette}</span></div>
        <div class="big">${maskedIconHtml(iconDataUrl, 190)}</div>
        <div class="cname">${concept.name}</div>
        <div class="ctag">${concept.tagline}</div>
        <div class="small-row">${small}</div>
      </div>`;
    })
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${FONT_CSS}
    *{margin:0;padding:0;box-sizing:border-box}
    body{width:1720px;height:1010px;background:radial-gradient(1000px 700px at 80% 0%, rgba(255,130,80,.14), transparent 65%),radial-gradient(900px 700px at 0% 100%, rgba(112,104,255,.14), transparent 65%),#111013;color:#f7f1e7;font-family:'Inter',sans-serif;overflow:hidden;}
    .wrap{padding:34px 38px 30px;height:1010px;display:flex;flex-direction:column;}
    .head{display:flex;align-items:baseline;justify-content:space-between;margin-bottom:22px;}
    .head h1{font-family:'Iowan Old Style',Palatino,Georgia,serif;font-size:40px;letter-spacing:-1.2px;font-weight:600;}
    .head span{font-size:14px;color:rgba(247,241,231,.5);}
    .grid{flex:1;display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:repeat(2,1fr);gap:20px;}
    .card{background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.09);border-radius:26px;padding:18px 20px 16px;display:flex;flex-direction:column;align-items:center;position:relative;}
    .card-top{position:absolute;top:16px;left:18px;right:18px;display:flex;justify-content:space-between;align-items:center;}
    .num{font-size:12px;font-weight:700;letter-spacing:1.2px;color:rgba(247,241,231,.35);}
    .pals{display:flex;gap:5px;}
    .swatch{width:14px;height:14px;border-radius:5px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.22);}
    .big{margin-top:26px;filter:drop-shadow(0 22px 30px rgba(0,0,0,.5));}
    .cname{margin-top:18px;font-size:18px;font-weight:650;letter-spacing:-0.2px;text-align:center;}
    .ctag{margin-top:4px;font-size:12.5px;color:rgba(247,241,231,.5);text-align:center;}
    .small-row{margin-top:auto;display:flex;align-items:flex-end;gap:12px;padding-top:14px;opacity:.95;}
    .small-row img{box-shadow:0 5px 10px rgba(0,0,0,.35);}
  </style></head><body><div class="wrap">
    <div class="head"><h1>BornFluent — App Icon Concepts</h1><span>${CONCEPTS.length} concepts · same iOS &amp; Android launcher mockups · evaluate at 29–64 px</span></div>
    <div class="grid">${cards}</div>
  </div></body></html>`;
}

function galleryHtml(items) {
  const sections = items
    .map(({ concept, iconDataUrl }, i) => {
      const palette = concept.palette
        .map((hex) => `<span class="swatch" style="background:${hex}" title="${hex}"></span>`)
        .join('');
      const small = [120, 80, 60, 40, 29, 20]
        .map((s) => `<div class="sz">${maskedIconHtml(iconDataUrl, s)}<span>${s}px</span></div>`)
        .join('');
      return `<section class="concept" id="${concept.id}">
        <div class="info">
          <div class="eyebrow">Concept ${String(i + 1).padStart(2, '0')}</div>
          <h2>${concept.name}</h2>
          <div class="tag">${concept.tagline}</div>
          <p>${concept.description}</p>
          <div class="row"><strong>Palette</strong><div class="swatches">${palette}</div></div>
          <div class="row"><strong>Type</strong><span>${concept.fonts}</span></div>
          <div class="row"><strong>Files</strong><a href="icons/${concept.id}-1024.png">1024px PNG</a><a href="mockups/${concept.id}-sheet.png">design sheet</a><a href="mockups/${concept.id}-ios.png">iPhone mockup</a><a href="mockups/${concept.id}-android.png">Android mockup</a></div>
          <div class="sizes">${small}</div>
        </div>
        <div class="shots">
          <img src="mockups/${concept.id}-sheet.png" alt="${concept.name} design sheet">
          <div class="phones">
            <img src="mockups/${concept.id}-ios.png" alt="iOS mockup">
            <img src="mockups/${concept.id}-android.png" alt="Android mockup">
          </div>
        </div>
      </section>`;
    })
    .join('\n');

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BornFluent — App Icon Concepts</title><style>${FONT_CSS}
    *{box-sizing:border-box}
    body{margin:0;background:#111013;color:#f7f1e7;font-family:'Inter',system-ui,sans-serif;}
    header{padding:48px 6vw 28px;}
    header h1{font-family:'Iowan Old Style',Palatino,Georgia,serif;font-size:clamp(34px,5vw,64px);letter-spacing:-2px;margin:0 0 10px;font-weight:600;}
    header p{color:rgba(247,241,231,.6);max-width:760px;line-height:1.5;font-size:16px;}
    .nav{display:flex;flex-wrap:wrap;gap:8px;padding:0 6vw 32px;}
    .nav a{color:#ffc49e;text-decoration:none;font-size:13px;border:1px solid rgba(255,255,255,.14);padding:7px 12px;border-radius:999px;background:rgba(255,255,255,.04);}
    .overview{padding:0 6vw 36px;}
    .overview img{width:100%;border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.5);}
    .concept{border-top:1px solid rgba(255,255,255,.1);padding:48px 6vw;display:grid;grid-template-columns:340px minmax(0,1fr);gap:40px;align-items:start;}
    .info h2{font-family:'Iowan Old Style',Palatino,Georgia,serif;font-size:34px;letter-spacing:-.8px;margin:6px 0 4px;font-weight:600;}
    .eyebrow{font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#ff9b6a;font-weight:700;}
    .tag{color:#ffc49e;font-weight:600;margin-bottom:14px;}
    .info p{color:rgba(247,241,231,.72);line-height:1.55;font-size:15px;}
    .row{display:flex;gap:12px;align-items:center;margin-top:14px;font-size:13px;color:rgba(247,241,231,.7);flex-wrap:wrap;}
    .row strong{font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:rgba(247,241,231,.4);min-width:60px;}
    .row a{color:#ffc49e;}
    .swatches{display:flex;gap:6px;}
    .swatch{width:20px;height:20px;border-radius:6px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25);}
    .sizes{display:flex;align-items:flex-end;gap:16px;margin-top:26px;flex-wrap:wrap;}
    .sz{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:10px;color:rgba(247,241,231,.4);}
    .sz img{box-shadow:0 6px 12px rgba(0,0,0,.4);}
    .shots img{display:block;width:100%;border-radius:14px;box-shadow:0 20px 50px rgba(0,0,0,.45);}
    .shots .phones{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:20px;}
    @media (max-width:900px){.concept{grid-template-columns:1fr;}}
  </style></head><body>
    <header>
      <h1>BornFluent — App Icon Concepts</h1>
      <p>Eight directions exploring different marks, colours and typography, each mocked up on iOS and Android home screens with the same wallpaper and neighbouring apps so you can compare fairly. Small-size strips show how each icon holds up at 20–120 px.</p>
    </header>
    <div class="nav">${items.map(({ concept }, i) => `<a href="#${concept.id}">${String(i + 1).padStart(2, '0')} · ${concept.name}</a>`).join('')}</div>
    <div class="overview"><img src="overview.png" alt="Overview contact sheet"></div>
    ${sections}
  </body></html>`;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

async function renderIcon(page, concept, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<!doctype html><html><head><meta charset="utf-8"><style>${FONT_CSS}
      *{margin:0;padding:0;box-sizing:border-box}
      html,body{width:${size}px;height:${size}px;overflow:hidden;background:#000}
      svg{display:block;width:${size}px;height:${size}px}
    </style></head><body><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${concept.svg}</svg></body></html>`,
    { waitUntil: 'load' },
  );
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(120);
  return page.screenshot({ type: 'png' });
}

async function renderHtml(page, html, width, height) {
  await page.setViewportSize({ width, height });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(150);
  return page.screenshot({ type: 'png' });
}

async function main() {
  await fsp.mkdir(iconsDir, { recursive: true });
  await fsp.mkdir(mockupsDir, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({ deviceScaleFactor: 1, colorScheme: 'dark' });
  const page = await context.newPage();

  const items = [];
  for (const concept of CONCEPTS) {
    process.stdout.write(`Rendering ${concept.id}... `);
    const iconBuffer = await renderIcon(page, concept, 1024);
    const iconPath = path.join(iconsDir, `${concept.id}-1024.png`);
    await fsp.writeFile(iconPath, iconBuffer);
    const iconDataUrl = `data:image/png;base64,${iconBuffer.toString('base64')}`;
    items.push({ concept, iconDataUrl });

    const sheet = await renderHtml(
      page,
      sheetHtml(concept, iconDataUrl, CONCEPTS.indexOf(concept)),
      1480,
      1000,
    );
    await fsp.writeFile(path.join(mockupsDir, `${concept.id}-sheet.png`), sheet);

    // Individual device screenshots at 2x for close inspection.
    const iosHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${FONT_CSS}${PHONE_CSS}
      *{margin:0;padding:0;box-sizing:border-box}
      body{background:#0f0e12;display:flex;align-items:center;justify-content:center;width:430px;height:884px;overflow:hidden}
      .phone{transform:scale(1.0)}
    </style></head><body>${iosHomeScreen(iconDataUrl)}</body></html>`;
    await page.setViewportSize({ width: 430, height: 884 });
    const iosShot = await renderHtml(page, iosHtml, 430, 884);
    await fsp.writeFile(path.join(mockupsDir, `${concept.id}-ios.png`), iosShot);

    const androidHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${FONT_CSS}${PHONE_CSS}
      *{margin:0;padding:0;box-sizing:border-box}
      body{background:#0f0e12;display:flex;align-items:center;justify-content:center;width:438px;height:898px;overflow:hidden}
    </style></head><body>${androidHomeScreen(iconDataUrl)}</body></html>`;
    await page.setViewportSize({ width: 438, height: 898 });
    const androidShot = await renderHtml(page, androidHtml, 438, 898);
    await fsp.writeFile(path.join(mockupsDir, `${concept.id}-android.png`), androidShot);
    console.log('done');
  }

  process.stdout.write('Rendering overview... ');
  const overview = await renderHtml(page, overviewHtml(items), 1720, 1010);
  await fsp.writeFile(path.join(outDir, 'overview.png'), overview);
  // Overview should be crisp; re-render at 1.5x? Keep 1720×1010, which is already sharp.
  console.log('done');

  await fsp.writeFile(path.join(outDir, 'index.html'), galleryHtml(items));
  console.log(`Wrote ${items.length} concepts to ${path.relative(repoRoot, outDir)}/`);
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
