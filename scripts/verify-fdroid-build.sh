#!/usr/bin/env bash
# Verify the F-Droid source-build recipe locally:
#   clean web build -> Capacitor sync -> Gradle unsigned release APK,
#   then assert package/version, no debug cleartext manifest override, and no
#   GMS/Firebase runtime dependencies or classes.
#
# Requirements: Node 20.19+/22.12+, JDK 21, Android SDK platform 35 + build-tools.
# Usage: scripts/verify-fdroid-build.sh
# Env:
#   JAVA_HOME / ANDROID_HOME (or ANDROID_SDK_ROOT / app/android/local.properties)
#   SKIP_NPM_CI=1   reuse existing app/node_modules instead of running `npm ci`
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$ROOT/app"
ANDROID_DIR="$APP_DIR/android"
BUILD_GRADLE="$ANDROID_DIR/app/build.gradle"

die() { echo "ERROR: $*" >&2; exit 1; }
log() { echo "==> $*"; }

command -v node >/dev/null 2>&1 || die "node is required"
command -v npm >/dev/null 2>&1 || die "npm is required"
command -v unzip >/dev/null 2>&1 || die "unzip is required"

if [ -z "${JAVA_HOME:-}" ]; then
  if command -v java >/dev/null 2>&1; then
    JAVA_HOME="$(dirname "$(dirname "$(readlink -f "$(command -v java)" 2>/dev/null || command -v java)")")"
    export JAVA_HOME
  else
    die "JAVA_HOME or java is required (JDK 21)"
  fi
fi
[ -x "$JAVA_HOME/bin/java" ] || die "JAVA_HOME does not contain bin/java: $JAVA_HOME"

if [ -z "${ANDROID_HOME:-}" ]; then
  if [ -n "${ANDROID_SDK_ROOT:-}" ]; then
    ANDROID_HOME="$ANDROID_SDK_ROOT"
  elif [ -f "$ANDROID_DIR/local.properties" ]; then
    ANDROID_HOME="$(sed -nE 's/^[[:space:]]*sdk\.dir[[:space:]]*=[[:space:]]*(.*)$/\1/p' "$ANDROID_DIR/local.properties" | head -1)"
  fi
fi
[ -n "${ANDROID_HOME:-}" ] && [ -d "$ANDROID_HOME" ] || die "ANDROID_HOME (or app/android/local.properties sdk.dir) must point to the Android SDK"
export ANDROID_HOME
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$PATH"

log "Versions: node $(node -v), java $("$JAVA_HOME/bin/java" -version 2>&1 | head -1), Android SDK $ANDROID_HOME"

VERSION_CODE="$(sed -nE 's/^[[:space:]]*versionCode[[:space:]]+([0-9]+).*/\1/p' "$BUILD_GRADLE" | head -1)"
VERSION_NAME="$(sed -nE 's/^[[:space:]]*versionName[[:space:]]+"([^"]+)".*/\1/p' "$BUILD_GRADLE" | head -1)"
[ -n "$VERSION_CODE" ] && [ -n "$VERSION_NAME" ] || die "Could not read static versionCode/versionName from $BUILD_GRADLE"
log "Expected package: dev.bornfluent.app, versionName $VERSION_NAME, versionCode $VERSION_CODE"

cd "$APP_DIR"
if [ "${SKIP_NPM_CI:-0}" != "1" ]; then
  log "Installing locked npm dependencies (npm ci)"
  npm ci --no-audit --no-fund
fi

log "Clean web build"
rm -rf "$APP_DIR/dist"
npm run build

log "Capacitor Android sync + local native plugin patch"
rm -rf "$ANDROID_DIR/app/src/main/assets/public"
npx cap sync android
node "$ROOT/scripts/patch-native-config.mjs"

log "Gradle clean assembleRelease (unsigned unless keystore.properties exists)"
(cd "$ANDROID_DIR" && ./gradlew clean assembleRelease)

APK="$ANDROID_DIR/app/build/outputs/apk/release/app-release-unsigned.apk"
if [ ! -f "$APK" ]; then
  # A signing config was present locally; accept the signed release APK and verify it too.
  APK="$ANDROID_DIR/app/build/outputs/apk/release/app-release.apk"
fi
[ -f "$APK" ] || die "Release APK not found under $ANDROID_DIR/app/build/outputs/apk/release/"
log "APK: $APK ($(du -h "$APK" | cut -f1))"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

AAPT=""
if [ -d "$ANDROID_HOME/build-tools" ]; then
  AAPT="$(find "$ANDROID_HOME/build-tools" -maxdepth 2 -type f -name aapt 2>/dev/null | sort -V | tail -1 || true)"
fi
if [ -n "$AAPT" ] && [ -x "$AAPT" ]; then
  "$AAPT" dump badging "$APK" > "$TMP_DIR/badging.txt"
  PKG="$(sed -nE "s/^package: name='([^']+)'.*/\1/p" "$TMP_DIR/badging.txt" | head -1)"
  VC="$(sed -nE "s/^package: name='[^']+' versionCode='([^']+)'.*/\1/p" "$TMP_DIR/badging.txt" | head -1)"
  VN="$(sed -nE "s/^package: name='[^']+' versionCode='[^']+' versionName='([^']+)'.*/\1/p" "$TMP_DIR/badging.txt" | head -1)"
  "$AAPT" dump xmltree "$APK" AndroidManifest.xml > "$TMP_DIR/manifest.xml.txt"
else
  command -v apkanalyzer >/dev/null 2>&1 || die "Neither Android build-tools aapt nor apkanalyzer is available"
  PKG="$(apkanalyzer manifest application-id "$APK" | tr -d '\r')"
  VC="$(apkanalyzer manifest version-code "$APK" | tr -d '\r')"
  VN="$(apkanalyzer manifest version-name "$APK" | tr -d '\r')"
  apkanalyzer manifest print "$APK" > "$TMP_DIR/manifest.xml.txt"
fi

[ "$PKG" = "dev.bornfluent.app" ] || die "Unexpected package name: $PKG"
[ "$VC" = "$VERSION_CODE" ] || die "APK versionCode $VC != build.gradle versionCode $VERSION_CODE"
[ "$VN" = "$VERSION_NAME" ] || die "APK versionName $VN != build.gradle versionName $VERSION_NAME"
log "APK badging verified: $PKG $VN ($VC)"

if grep -Eq 'usesCleartextTraffic|networkSecurityConfig' "$TMP_DIR/manifest.xml.txt"; then
  echo "--- release manifest matches ---" >&2
  grep -En 'usesCleartextTraffic|networkSecurityConfig' "$TMP_DIR/manifest.xml.txt" >&2 || true
  die "Release manifest contains a cleartext/network-security override"
fi
log "Release manifest has no cleartext/network-security debug override"

log "Checking release runtime dependency tree for GMS/Firebase"
(cd "$ANDROID_DIR" && ./gradlew :app:dependencies --configuration releaseRuntimeClasspath > "$TMP_DIR/deps.txt")
if grep -Ev '^[[:space:]]*$' "$TMP_DIR/deps.txt" | grep -E 'com\.google\.android\.gms|com\.google\.firebase|com\.google\.gms|play-services' > "$TMP_DIR/gms-deps.txt"; then
  cat "$TMP_DIR/gms-deps.txt" >&2
  die "GMS/Firebase/Play Services runtime dependency found"
fi
log "No GMS/Firebase runtime dependencies"

log "Checking APK dex for GMS/Firebase classes"
if unzip -p "$APK" 'classes*.dex' | grep -aoE 'Lcom/google/(android/gms|firebase)/' > "$TMP_DIR/gms-dex.txt"; then
  die "GMS/Firebase class found in APK dex: $(head -1 "$TMP_DIR/gms-dex.txt")"
fi
log "No GMS/Firebase classes in APK dex"

echo "PASS: F-Droid build verification succeeded for dev.bornfluent.app $VERSION_NAME ($VERSION_CODE)"
