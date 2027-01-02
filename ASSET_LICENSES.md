# Licenses and asset provenance

BornFluent is distributed under the **BornFluent Source-Available License,
Version 1.1** (see [`LICENSE`](LICENSE)): you may view, run, and modify the
source code for personal, non-commercial use, including self-hosting a private
instance. Commercial use, redistribution, paid or hosted third-party services,
clones, and app-store distribution require written permission from the Owner.
The BornFluent name, logo, and app icons are trademarks (see
[`TRADEMARK.md`](TRADEMARK.md)). This file documents the license/provenance of
every category of material in the repository.

## App source code and original scripts

- `app/` (React/Vite/Capacitor source, Android/iOS native code, tests, build
  scripts), `api-mock/`, `scripts/`, `docs/`, `fastlane/`, and the `fdroid/`
  metadata are original work by the BornFluent contributors and are licensed
  under the **BornFluent Source-Available License, Version 1.1** (see
  `LICENSE`).
- JavaScript/npm dependencies are not vendored in git; they are installed from
  `app/package-lock.json` at build time and carry their own licenses (all
  permissive: Apache-2.0, MIT, ISC, BSD, and SIL OFL-1.1 for fonts). No
  proprietary or non-free npm dependencies are used.

## Bundled fonts

The web bundle includes variable font files from npm packages (installed at
build time and copied into `app/dist/`):

| Font | Package | Copyright | License |
| --- | --- | --- | --- |
| Inter Variable | `@fontsource-variable/inter` | Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter) | SIL Open Font License 1.1 |
| Noto Sans SC Variable | `@fontsource-variable/noto-sans-sc` | Copyright Google Inc. | SIL Open Font License 1.1 |

The full OFL-1.1 license texts, including the copyright lines above, are copied
in [`licenses/Inter-OFL-1.1.txt`](licenses/Inter-OFL-1.1.txt) and
[`licenses/Noto-Sans-SC-OFL-1.1.txt`](licenses/Noto-Sans-SC-OFL-1.1.txt).
The fonts are redistributed unmodified under the OFL; the app does not sell
the fonts by themselves and does not use reserved font names for modified
versions.

## Chinese learning content

Bundled Chinese vocabulary, stories, covers, and audio under `app/public/` and
seed data under `content/` derive from the following sources:

- **HSK 3.0 terms, pinyin, POS, traditional forms, variants**:
  [`ivankra/hsk30`](https://github.com/ivankra/hsk30) — **MIT**.
- **English definitions**: [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict) —
  **CC BY-SA 4.0**
  (<https://creativecommons.org/licenses/by-sa/4.0/>). Changes: entries were
  filtered to the HSK vocabulary, deduplicated, converted to JSON, and joined
  with HSK terms and frequency ranks. Derived dictionary data in this
  repository is shared under CC BY-SA 4.0; attribution to CC-CEDICT and this
  statement of changes are preserved.
- **Frequency ranks**: [`drkameleon/complete-hsk-vocabulary`](https://github.com/drkameleon/complete-hsk-vocabulary) —
  **MIT**.

The in-app `/attribution` page (`app/src/pages/LegalPage.tsx`) repeats these
notices and license links, and the in-app `/license` page displays the
BornFluent Source-Available License terms.

## Russian learning content

The bundled Russian starter dataset (`content/ru/`, `app/public/content/ru/`,
and `app/public/covers/ru/`) is an **original, hand-curated development
fixture** created for this repository; it is not a bulk export of a dictionary,
morphology database, or frequency corpus. It is distributed under the project's
BornFluent Source-Available License, Version 1.1. `content/ru/ATTRIBUTION.md` (copied to
`app/public/content/ru/ATTRIBUTION.md`) documents this and lists the
CC BY-SA 4.0 / CC BY 4.0 / CC BY 2.5 / CC0 upstream candidates that must be
attributed if the starter fixture is later replaced with production Russian
dictionary data. No third-party non-free Russian assets are bundled.

## Spanish learning content

The bundled Spanish starter dataset (`content/es/`, `app/public/content/es/`,
and `app/public/covers/es/`) is an **original, hand-curated development
fixture** created for this repository; it is not a bulk export of a dictionary
or frequency corpus. It is distributed under the project's BornFluent
Source-Available License, Version 1.1. `frequency_rank` values are sequential
ranks derived from the hermitdave/FrequencyWords Spanish list (`es_50k`, MIT);
see `content/es/ATTRIBUTION.md` (copied to `app/public/content/es/ATTRIBUTION.md`)
for the full notice and the license links for upstream candidates that must be
attributed if the fixture is later replaced with production Spanish dictionary
data. No third-party non-free Spanish assets are bundled.

## French learning content

The bundled French starter dataset (`content/fr/`, `app/public/content/fr/`,
and `app/public/covers/fr/`) is an **original, hand-curated development
fixture** created for this repository; it is not a bulk export of a dictionary
or frequency corpus. It is distributed under the project's BornFluent
Source-Available License, Version 1.1. `frequency_rank` values use a
deterministic curated fixture ordering with no external frequency corpus
bundled; see `content/fr/ATTRIBUTION.md` (copied to
`app/public/content/fr/ATTRIBUTION.md`) for the full notice, audio voice
details, and the license links for upstream candidates that must be attributed
if the fixture is later replaced with production French dictionary data. No
third-party non-free French assets are bundled.

## Story text, cover artwork, and audio

- Story text, exercises, and vocabulary entries in `content/` and the generated
  catalogs in `app/public/content/` were authored or generated for BornFluent
  under the project operator's accounts (generation/verification with DeepSeek
  models). They are original project content distributed under the BornFluent
  Source-Available License, Version 1.1 (dictionary definitions remain under
  their upstream CC BY-SA 4.0 license as noted above).
- Story cover images (`app/public/covers/**/*.svg`, `content/seed/covers/`,
  `content/ru/seed/covers/`, `content/es/seed/covers/`, `content/fr/seed/covers/`) are original SVG artwork generated for BornFluent
  and distributed under the BornFluent Source-Available License, Version 1.1.
- Word and story audio (`content/seed/audio/`, `content/ru/seed/audio/`, `content/es/seed/audio/`, `content/fr/seed/audio/`) was
  synthesized for BornFluent with Azure AI Speech neural voices under the
  operator's Azure account, and is distributed under the BornFluent
  Source-Available License, Version 1.1. No third-party non-free recordings or
  music are bundled.

## Screenshots and store assets

`store-assets/`, `screenshots/`, and `fastlane/metadata/android/en-US/images/`
contain screenshots and graphics generated from the BornFluent app itself by
the project operator. They contain no third-party copyrighted artwork and are
included under the BornFluent Source-Available License, Version 1.1; you may
copy and modify them for personal, non-commercial use as part of the Software.
App and store icons are original BornFluent brand assets and are covered by the
trademark terms in [`TRADEMARK.md`](TRADEMARK.md).

## Android build notes (not assets)

The Android manifest contains an Android Auto metadata entry
(`com.google.android.gms.car.application` → `res/xml/automotive_app_desc.xml`)
and a trusted-client package-name check in `AudioPlaybackService`. These are
platform metadata/allow-list strings only; the app has **no** Google Play
Services, Firebase, or GMS dependency and uses no proprietary build plugin.
