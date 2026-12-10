#!/usr/bin/env bash
# Build a signed PDF Editor APK without Gradle.
# Requires: JDK 17 (JAVA_HOME), Android SDK platform 34 + build-tools 34 (ANDROID_HOME), curl, zip.
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(cd .. && pwd)"          # repo root (web app source)
APP="$PWD"
BUILD="$APP/build"
WWW="$APP/app/src/main/assets/www"
: "${JAVA_HOME:?Set JAVA_HOME to JDK 17}"
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK}"
BT="$ANDROID_HOME/build-tools/34.0.0"
ANDROID_JAR="$ANDROID_HOME/platforms/android-34/android.jar"
export PATH="$JAVA_HOME/bin:$BT:$PATH"

# ---- 1. Bundle the web app + libraries (offline) ----
rm -rf "$WWW" "$BUILD"
mkdir -p "$WWW/css" "$WWW/js" "$WWW/icons" "$WWW/lib" "$BUILD/classes" "$BUILD/dex"
mkdir -p "$WWW/fonts" && cp "$ROOT/fonts/"*.ttf "$WWW/fonts/"
cp "$ROOT/index.html" "$WWW/index.html"
cp "$ROOT/css/style.css" "$WWW/css/style.css"
cp "$ROOT/js/app.js" "$WWW/js/app.js"
cp "$ROOT/icons/icon.svg" "$WWW/icons/icon.svg" 2>/dev/null || true
cp "$ROOT/manifest.webmanifest" "$WWW/manifest.webmanifest" 2>/dev/null || true
dl() { curl -fsSL --retry 3 -o "$2" "$1"; }
dl "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.min.js"        "$WWW/lib/pdf.min.js"
dl "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.worker.min.js" "$WWW/lib/pdf.worker.min.js"
dl "https://cdn.jsdelivr.net/npm/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js" "$WWW/lib/fontkit.umd.min.js"
dl "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js"                  "$WWW/lib/pdf-lib.min.js"
dl "https://cdn.jsdelivr.net/npm/node-forge@1.3.1/dist/forge.min.js"                  "$WWW/lib/forge.min.js"
# Rewrite CDN URLs to bundled local files; drop PWA manifest/service worker in-app.
python3 - "$WWW" <<'PYEOF'
import re, sys
from pathlib import Path
www = Path(sys.argv[1])
idx = (www / 'index.html').read_text()
idx = idx.replace('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.min.js', 'lib/pdf.min.js')
idx = idx.replace('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js', 'lib/pdf-lib.min.js')
idx = idx.replace('https://cdn.jsdelivr.net/npm/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js', 'lib/fontkit.umd.min.js')
idx = re.sub(r'<link rel="manifest"[^>]*>', '', idx)
idx = idx.replace('css/style.css?v=2.8', 'css/style.css').replace('js/app.js?v=2.8', 'js/app.js')
(www / 'index.html').write_text(idx)
app = (www / 'js/app.js').read_text()
app = app.replace('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.worker.min.js', 'lib/pdf.worker.min.js')
app = app.replace('https://cdn.jsdelivr.net/npm/node-forge@1.3.1/dist/forge.min.js', 'lib/forge.min.js')
app = app.replace("window.__PDF_EDITOR_VERSION = '1.5'", "window.__PDF_EDITOR_VERSION = '2.8'")
# No service worker inside the native app.
app = re.sub(r"if \('serviceWorker' in navigator\) \{.*?\n\}\n", "", app, flags=re.S)
(www / 'js/app.js').write_text(app)
PYEOF

# ---- 2. Launcher icon ----
ICON_DIR="$APP/app/src/main/res/mipmap-xxxhdpi"
mkdir -p "$ICON_DIR"
if [ -f "$ROOT/icons/icon-512.png" ]; then
  cp "$ROOT/icons/icon-512.png" "$ICON_DIR/ic_launcher.png"
elif command -v rsvg-convert >/dev/null; then
  rsvg-convert -w 512 -h 512 "$ROOT/icons/icon.svg" -o "$ICON_DIR/ic_launcher.png"
else
  echo "Need icons/icon-512.png or rsvg-convert for the launcher icon" >&2; exit 1
fi

# ---- 3. Compile + package ----
"$BT/aapt2" compile --dir "$APP/app/src/main/res" -o "$BUILD/res.zip"
"$BT/aapt2" link -o "$BUILD/unsigned.apk" -I "$ANDROID_JAR" \
  --manifest "$APP/app/src/main/AndroidManifest.xml" \
  -A "$APP/app/src/main/assets" "$BUILD/res.zip"
javac -source 17 -target 17 -cp "$ANDROID_JAR" -d "$BUILD/classes" \
  $(find "$APP/app/src/main/java" -name '*.java')
"$BT/d8" --lib "$ANDROID_JAR" --output "$BUILD/dex" $(find "$BUILD/classes" -name '*.class')
(cd "$BUILD/dex" && zip -q "$BUILD/unsigned.apk" classes.dex)
"$BT/zipalign" -f 4 "$BUILD/unsigned.apk" "$BUILD/aligned.apk"

# ---- 4. Sign ----
KEYSTORE="${KEYSTORE:-$APP/release.jks}"
KS_PASS="${KEYSTORE_PASSWORD:-$(openssl rand -hex 16)}"
KEY_ALIAS="${KEY_ALIAS:-pdfeditor}"
KEY_PASS="${KEY_PASSWORD:-$KS_PASS}"
if [ ! -f "$KEYSTORE" ]; then
  echo "No release keystore found; generating one at $KEYSTORE (keep it safe, do not commit)."
  keytool -genkeypair -keystore "$KEYSTORE" -alias "$KEY_ALIAS" \
    -storepass "$KS_PASS" -keypass "$KEY_PASS" -keyalg RSA -keysize 2048 \
    -validity 10000 -dname "CN=PDF Editor, O=Shubham Patel, C=CA"
fi
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass "pass:$KS_PASS" \
  --ks-key-alias "$KEY_ALIAS" --key-pass "pass:$KEY_PASS" \
  --out "$BUILD/PDF-Editor.apk" "$BUILD/aligned.apk"
"$BT/apksigner" verify --verbose "$BUILD/PDF-Editor.apk"
echo "APK: $BUILD/PDF-Editor.apk"
