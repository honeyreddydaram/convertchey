#!/usr/bin/env bash
# Refreshes vendor/ from the official npm packages. Only needed to update a library.
# Usage: npm install && bash tools/vendor.sh
set -euo pipefail
cd "$(dirname "$0")/.."
N="${NODE_MODULES:-node_modules}"
rm -rf vendor && mkdir -p vendor/fonts vendor/pdfjs
take() { # package, file, licence file, name
  mkdir -p "vendor/$4"; cp "$N/$1/$2" "vendor/$4/"; cp "$N/$1/$3" "vendor/$4/"
  echo "$1 $(node -p "JSON.parse(require('fs').readFileSync('$N/$1/package.json')).version")  <-  $2" >> vendor/SOURCES.txt
}
echo "Unmodified files from the official npm packages (package, version, file):" > vendor/SOURCES.txt
take mediabunny dist/bundles/mediabunny.min.mjs LICENSE mediabunny
take @mediabunny/mp3-encoder dist/bundles/mediabunny-mp3-encoder.min.mjs LICENSE mp3-encoder
take pdf-lib dist/pdf-lib.esm.min.js LICENSE.md pdf-lib
take mammoth mammoth.browser.min.js LICENSE mammoth
take fflate esm/browser.js LICENSE fflate
take js-yaml dist/js-yaml.mjs LICENSE js-yaml
take marked lib/marked.esm.js LICENSE marked
take dompurify dist/purify.es.mjs LICENSE dompurify
take turndown lib/turndown.browser.es.js LICENSE turndown
take heic-to dist/csp/heic-to.js LICENSE heic-to
take qrcode-generator dist/qrcode.mjs package.json qrcode-generator
take gifenc dist/gifenc.esm.js LICENSE.md gifenc
take exceljs dist/exceljs.min.js LICENSE exceljs
take pdfjs-dist legacy/build/pdf.min.mjs LICENSE pdfjs
cp "$N"/pdfjs-dist/legacy/build/pdf.worker.min.mjs vendor/pdfjs/
cp -r "$N"/pdfjs-dist/{cmaps,standard_fonts,wasm,iccs} vendor/pdfjs/
rm -f vendor/pdfjs/wasm/*quickjs* vendor/pdfjs/wasm/*QUICKJS*
for f in barlow/files/barlow-latin-{400,600} barlow/files/barlow-latin-ext-{400,600} barlow-semi-condensed/files/barlow-semi-condensed-latin-700; do
  cp "$N/@fontsource/$f-normal.woff2" vendor/fonts/
done
cp "$N/@fontsource/barlow/LICENSE" vendor/fonts/
