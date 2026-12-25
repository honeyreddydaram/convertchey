<img src="icons/icon.svg" width="72" alt="">

# ConvertChey

A free website with many converters in one place. There is no account, no subscription and no server to pay for:
everything runs inside the visitor's browser, and files are never uploaded.

## What it converts

| | |
|---|---|
| **Units** | Size next to a person, drawn to scale; length, weight, temperature, area, volume, speed, time, data, internet speed, pressure, energy, power, fuel, force, torque, angle, frequency, density, cooking |
| **Images** | JPG, PNG, WebP, HEIC, GIF, SVG, AVIF, BMP, ICO; resize and compress; images to PDF; Base64; colour codes |
| **Documents** | Compare two drawings or files and see what changed; PDF to images, Word or text; merge, split and rotate PDFs; remove a known password or a watermark from a PDF; Word to PDF, HTML, Markdown or text; Markdown and HTML to Word; DWG and DXF to PDF, SVG, PNG, DXF or DWG; hand sketch to DWG, DXF or SVG; PDF to DWG or DXF; PowerPoint to PDF or pictures; PDF to PowerPoint; ZIP |
| **Audio and video** | MP3, WAV, M4A, OGG, FLAC; MP4, WebM, MOV, MKV; sound from video; video to GIF |
| **Data files** | JSON, YAML, XML, CSV, TSV, Excel |
| **Text and codes** | Letter case, Base64, URL, hex, binary, HTML entities, Morse, QR codes, hashes |
| **Numbers and money** | Currency, number systems, Roman numerals, numbers to words |
| **Date and time** | Time zones, Unix timestamps, days between dates |

The search box also answers questions directly, such as `5 km to miles` or `100 f to c`.

## Open it on your computer

**Windows:** double-click **`Start Converter.bat`**. Nothing is installed. Keep the small window open while you use it.

**Mac, Linux, or with Node.js:** run `node tools/serve.mjs`, then open http://localhost:8700.

Double-clicking `index.html` does not work, because browsers block this kind of page when it is opened straight from a file.

## Put it online for free (GitHub Pages)

1. On GitHub, open **Settings → Pages** in this repository.
2. Under **Source**, choose **Deploy from a branch**.
3. Choose the branch that holds these files and the folder `/ (root)`, then **Save**.

On GitHub's free plan the repository must be public for this. Any other host for plain files works too; there is no build step.

## Known limits

- **PDF to Word** takes out the text and guesses headings and paragraphs. Pictures, columns and exact layout are lost. Scanned PDFs have no text to take out.
- **DWG and DXF** to PDF, SVG or PNG shows the main drawing (model space) from above. Layout pages, 3D solids and attached pictures are left out. Drawings from before AutoCAD release 11 can't be opened.
- **Hand sketch to DWG** traces a photo or scan (`js/lib/sketch.js`). Engineering mode makes exact lines, arcs and circles; the two art modes make smooth splines or filled black shapes. Handwriting stays as lines.
- **PDF to DWG** gives lines, arcs, fills and text. A PDF doesn't store layers, blocks or dimensions. For scans, use the hand sketch converter.
- **PowerPoint to PDF** draws each slide as a picture with searchable text on top. Fonts missing on the device are replaced; animations, video and notes are left out. Old `.ppt` files are not supported.
- **PDF to PowerPoint** gives editable text boxes over a picture of everything else.
- **Remove a PDF password** needs the password; it does not guess. **Remove a PDF watermark** works on marks added to a PDF, not on scans or photos.
- **Word to PDF** uses the browser's print window ("Save as PDF"). Fonts and page layout can differ from Word.
- Old `.doc` and `.xls` files must first be saved as `.docx` and `.xlsx`.
- **Audio and video** rely on what the browser can encode. The latest Chrome and Edge handle the most. Very large videos can run out of memory.
- **Currency** rates come from [frankfurter.dev](https://frankfurter.dev) (European Central Bank, each working day). That is the only outside service the site uses. If it can't be reached, visitors can type their own rate.

## Privacy

The security rule at the top of `index.html` (Content-Security-Policy) makes the browser block any connection except to this site
and to frankfurter.dev for rates. Recently used converters, chosen cities and the last rates are remembered on the visitor's device only.

## For developers

Plain HTML, CSS and JavaScript modules, with no framework and no build step.

- `js/registry.js`: the list of converters. Add one here and it appears in the menus and in search.
- `js/lib/`: the conversion code
- `js/tools/`: the pages
- `js/ui.js`: shared parts, such as the file picker and the two-box text tool
- `vendor/`: libraries with their licences, unmodified except `acad-ts` (joined into one file, with one fix described in `tools/vendor.sh`) and `pptx-renderer` (minified); versions are in `vendor/SOURCES.txt`. Update with `npm install && bash tools/vendor.sh`, then change `CACHE` in `sw.js`.
- If you change the import map in `index.html`, run `node tools/csp-hash.mjs`.

```bash
npm install
npm test                # conversion maths and text
npm run test:browser    # every page and real files, needs Playwright with Chromium
```

## Pages and search engines

Every converter has its own address, such as `/hand-sketch-to-dwg/`. These page files are made by a script, so don't edit them by hand.

- Addresses and search titles are in `js/paths.js`. Help texts are in `js/pages.js`.
- After changing those files, `js/registry.js` or `index.html`, run `node tools/build-pages.mjs`. A test fails if you forget.
- To move to your own domain, change `SITE` at the top of `tools/build-pages.mjs` and run it again.
- Old links such as `#/length?v=5` still work.
