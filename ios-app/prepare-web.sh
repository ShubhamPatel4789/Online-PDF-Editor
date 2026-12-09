#!/usr/bin/env bash
# Copy the web app + JS libraries into ios-app/WebAssets (offline bundle).
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(cd .. && pwd)"
WWW="$PWD/WebAssets"
rm -rf "$WWW"
mkdir -p "$WWW/css" "$WWW/js" "$WWW/icons" "$WWW/lib"
cp "$ROOT/index.html" "$WWW/index.html"
cp "$ROOT/css/style.css" "$WWW/css/style.css"
cp "$ROOT/js/app.js" "$WWW/js/app.js"
cp "$ROOT/icons/icon.svg" "$WWW/icons/icon.svg" 2>/dev/null || true
dl() { curl -fsSL --retry 3 -o "$2" "$1"; }
dl "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.min.js"        "$WWW/lib/pdf.min.js"
dl "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.worker.min.js" "$WWW/lib/pdf.worker.min.js"
dl "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js"                  "$WWW/lib/pdf-lib.min.js"
dl "https://cdn.jsdelivr.net/npm/node-forge@1.3.1/dist/forge.min.js"                  "$WWW/lib/forge.min.js"
python3 - "$WWW" <<'PYEOF'
import re, sys
from pathlib import Path
www = Path(sys.argv[1])
idx = (www / 'index.html').read_text()
idx = idx.replace('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.min.js', 'lib/pdf.min.js')
idx = idx.replace('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js', 'lib/pdf-lib.min.js')
idx = re.sub(r'<link rel="manifest"[^>]*>', '', idx)
idx = idx.replace('css/style.css?v=1.8', 'css/style.css').replace('js/app.js?v=1.8', 'js/app.js')
(www / 'index.html').write_text(idx)
app = (www / 'js/app.js').read_text()
app = app.replace('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.worker.min.js', 'lib/pdf.worker.min.js')
app = app.replace('https://cdn.jsdelivr.net/npm/node-forge@1.3.1/dist/forge.min.js', 'lib/forge.min.js')
app = app.replace("window.__PDF_EDITOR_VERSION = '1.5'", "window.__PDF_EDITOR_VERSION = '1.8'")
app = re.sub(r"if \('serviceWorker' in navigator\) \{.*?\n\}\n", "", app, flags=re.S)
(www / 'js/app.js').write_text(app)
PYEOF
echo "WebAssets ready: $WWW"
