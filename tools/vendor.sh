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
take @neslinesli93/qpdf-wasm dist/qpdf.js LICENSE qpdf
cp "$N/@neslinesli93/qpdf-wasm/dist/qpdf.wasm" vendor/qpdf/
# acad-ts is many small files, so it is joined into one. Names are kept because the library looks at them while running.
mkdir -p vendor/acad-ts
# Fixes a bug in 3.10.0: layout viewports were written to DXF with broken coordinates and swapped codes, so other programs refused the file.
W="$N/@node-projects/acad-ts/dist/IO/DXF/DxfStreamWriter/DxfSectionWriterBase.js"
sed -i -E 's/write\((110|111|112), viewport\./writeVector(\1, viewport./; s/write\(50, viewport\.twistAngle/write(50, viewport.snapAngle/; s/write\(51, viewport\.circleZoomPercent/write(51, viewport.twistAngle/; s/write\(72, viewport\.displayUcsIcon, subclass\);/write(72, viewport.circleZoomPercent, subclass);\n        this._writer.write(71, viewport.displayUcsIcon, subclass);/' "$W"
grep -q 'writeVector(110, viewport' "$W" || { echo "The acad-ts fix no longer applies; check it." >&2; exit 1; }
npx esbuild "$N/@node-projects/acad-ts/dist/index.js" --bundle --minify-whitespace --minify-syntax --keep-names --format=esm --platform=browser --legal-comments=inline --outfile=vendor/acad-ts/acad-ts.mjs
cp "$N/@node-projects/acad-ts/LICENSE" vendor/acad-ts/
echo "@node-projects/acad-ts $(node -p "JSON.parse(require('fs').readFileSync('$N/@node-projects/acad-ts/package.json')).version")  <-  dist/index.js, joined into one file with esbuild, with one fix (see tools/vendor.sh)" >> vendor/SOURCES.txt
# pptx-renderer ships unminified, so it is made smaller here. It contains mtx-decompressor (MPL-2.0, source linked in its notices).
mkdir -p vendor/pptx-renderer; R="$N/@aiden0z/pptx-renderer"
npx esbuild "$R/dist/aiden0z-pptx-renderer.browser.es.js" --minify --format=esm --legal-comments=inline --outfile=vendor/pptx-renderer/pptx-renderer.mjs
cp "$R/LICENSE" "$R/THIRD_PARTY_NOTICES.md" vendor/pptx-renderer/; cp -r "$R/licenses" vendor/pptx-renderer/
echo "@aiden0z/pptx-renderer $(node -p "JSON.parse(require('fs').readFileSync('$R/package.json')).version")  <-  dist/aiden0z-pptx-renderer.browser.es.js, minified with esbuild" >> vendor/SOURCES.txt
