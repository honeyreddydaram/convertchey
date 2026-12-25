// Opens every page in a real browser, checks accessibility and layout, and converts real files.
// Needs: npm install, and Playwright with Chromium. Results are written to the folder in OUT, if set.
// With no argument all five parts run side by side. To run one: node tests/browser.mjs light|dark|files|tools|compare
import { createRequire } from 'node:module';
import { rm } from 'node:fs/promises';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { serve } from '../tools/serve.mjs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const PARTS = ['light', 'dark', 'files', 'tools', 'compare'], part = process.argv[2];
if (!part) {
  const codes = await Promise.all(PARTS.map((n) => new Promise((ok) => {
    let text = ''; const k = spawn(process.execPath, [fileURLToPath(import.meta.url), n]);
    for (const o of [k.stdout, k.stderr]) o.on('data', (d) => { text += d; });
    k.on('close', (code) => { console.log(`== ${n}\n${text}`); ok(code); });
  })));
  process.exit(codes.some(Boolean) ? 1 : 0);
}
if (!PARTS.includes(part)) throw new Error(`Unknown part ${part}`);
const PORT = 8712 + PARTS.indexOf(part);
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
let axe = process.env.AXE; if (!axe) axe = require.resolve('axe-core/axe.min.js');
const OUT = process.env.OUT; if (OUT) mkdirSync(OUT, { recursive: true });
const F = (n) => new URL(`./files/${n}`, import.meta.url).pathname;
const server = await serve(PORT), URL0 = `http://localhost:${PORT}/`, browser = await chromium.launch();
let bad = 0; const check = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };
const RATES = { amount: 1, base: 'EUR', date: '2026-12-23', rates: { USD: 1.25, INR: 100, GBP: 0.8 } };
async function context(opts) {
  const c = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true, bypassCSP: false, ...opts });
  await c.route('https://api.frankfurter.dev/**', (r) => r.fulfill({ json: RATES, headers: { 'access-control-allow-origin': '*' } }));
  return c;
}
const watch = (p, errs) => { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); };

const { TOOLS, CATEGORIES } = await import('../js/registry.js'), { PATHS } = await import('../js/paths.js');
const pages = ['', '?q=5 km to miles', '?q=zzzz', '#/nope', ...Object.values(PATHS).map(([slug]) => `${slug}/`)];
for (const [scheme, width] of [['light', 1280], ['dark', 360]].filter(([x]) => x === part)) {
  const c = await context({ colorScheme: scheme, viewport: { width, height: 800 } }), p = await c.newPage(), errs = []; watch(p, errs);
  const before = bad; await p.goto(URL0);
  // axe is added from the test side, so the page's own security rule still applies to everything else
  for (const path of pages) {
    errs.length = 0;
    await p.goto(URL0 + path); await p.waitForTimeout(150); await p.waitForFunction(() => document.querySelector('#menu a') && !document.querySelector('.loading') && (!document.querySelector('.work') || document.querySelector('.about'))); if (path.endsWith('/')) { const [t, slug] = [await p.title(), path.slice(0, -1)], want = Object.values(PATHS).find((x) => x[0] === slug)[1]; if (!t.startsWith(want) || !p.url().endsWith(path)) check(false, `title or address of ${path}: ${t} ${p.url()}`); }
    await p.evaluate(readFileSync(axe, 'utf8') + ';0');
    const r = await p.evaluate(async () => ({ v: (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] })).violations.map((x) => `${x.id}: ${x.nodes[0].target} ${x.nodes[0].failureSummary.slice(0, 160)}`), wide: document.documentElement.scrollWidth - innerWidth }));
    if (r.v.length || r.wide > 0 || errs.length) check(false, `${scheme} ${width}px /${path} ${JSON.stringify([r, errs])}`);
  }
  check(bad === before, `${pages.length} pages at ${width}px, ${scheme}: accessible, no sideways scroll, no errors`); await c.close();
}

const c = await context({}), errs = [];
async function convert(path, files, act) {
  const p = await c.newPage(); watch(p, errs);
  await p.goto(URL0 + '#/' + path); await p.locator('.filetool').waitFor();
  await p.locator('input[type=file]').setInputFiles([].concat(files).map(F));
  await act?.(p);
  await p.locator('.filetool .btn.main').first().click();
  await p.waitForFunction(() => document.querySelector('.results:not([hidden])') || document.querySelector('.filetool .status.bad'), null, { timeout: 90000 });
  const err = await p.locator('.filetool .status.bad').count() ? await p.locator('.filetool .status').textContent() : null, out = [];
  for (const a of await p.locator('.results a[download]').all()) {
    const [d] = await Promise.all([p.waitForEvent('download'), a.click()]);
    const b = readFileSync(await d.path()); out.push({ name: d.suggestedFilename(), b }); if (OUT) writeFileSync(`${OUT}/${path.replace(/\W+/g, '_')}__${d.suggestedFilename()}`, b);
  }
  const remark = await p.locator('.filetool .status').textContent();
  await p.close(); return { err, out, remark };
}
const magic = (b, s, at = 0) => b && b.subarray(at, at + s.length).toString('latin1') === s;
async function expect(what, path, files, test, act) {
  try { const r = await convert(path, files, act); let ok = false; try { ok = test(r); } catch { /* counted as a failure */ } check(ok, what + (ok ? '' : ` ${r.err || r.remark} ${r.out.map((o) => `${o.name} ${o.b.length}`)}`)); } catch (e) { check(false, `${what} ${e.message.split('\n')[0]}`); }
}
const opt = (label, v) => (p) => p.getByLabel(label, { exact: true }).selectOption(v);
const one = (sig, at) => (r) => r.out.length === 1 && magic(r.out[0].b, sig, at);
if (part === 'files') {
await expect('HEIC to JPG', 'image?to=jpg', 'iphone.heic', one('\xff\xd8\xff'));
await expect('several pictures to PNG', 'image?to=png', ['photo.jpg', 'art.svg', 'clear.png'], (r) => r.out.length === 3 && r.out.every((o) => magic(o.b, '\x89PNG')));
for (const [to, sig, at] of [['webp', 'WEBP', 8], ['gif', 'GIF89a'], ['bmp', 'BM'], ['ico', '\0\0\x01\0']]) await expect(`PNG to ${to.toUpperCase()}`, `image?to=${to}`, 'clear.png', one(sig, at));
await expect('resize', 'image?to=png', 'photo.jpg', (r) => r.out[0].b.readUInt32BE(16) === 400 && r.out[0].b.readUInt32BE(20) === 300, (p) => p.getByLabel('Width in pixels').fill('400'));
await expect('pictures to PDF', 'images-to-pdf', ['photo.jpg', 'clear.png', 'iphone.heic'], one('%PDF'));
await expect('PDF to PNG', 'pdf-to-images', 'doc.pdf', one('\x89PNG'));
await expect('PDF to text', 'pdf-to-word?to=txt', 'doc.pdf', (r) => /Report title[\s\S]*Hello bold[\s\S]*two/.test(r.out[0].b));
await expect('PDF to Word', 'pdf-to-word', 'doc.pdf', one('PK'));
await expect('wrong page number is explained', 'pdf-to-images', 'doc.pdf', (r) => /has 1 page/.test(r.err), (p) => p.getByLabel('Pages').fill('4'));
await expect('merge PDFs', 'merge-pdf', ['doc.pdf', 'doc.pdf'], one('%PDF'));
await expect('split and rotate PDF', 'split-pdf', 'doc.pdf', one('%PDF'), opt('Turn the pages', '90'));
await expect('Word to HTML', 'word?to=html', 'doc.docx', (r) => /<h1>Report title<\/h1>[\s\S]*<strong>bold<\/strong>[\s\S]*<li>two/.test(r.out[0].b));
await expect('Word to Markdown', 'word?to=md', 'doc.docx', (r) => /# Report title[\s\S]*\*\*bold\*\*[\s\S]*-\s+two[\s\S]*\| A \|/.test(r.out[0].b));
await expect('Excel to CSV, one per sheet', 'excel', 'book.xlsx', (r) => r.out.length === 2 && r.out[0].b.toString().includes('007,"Zoë, ""Z""",2024-02-01,1.5'));
await expect('Excel to JSON', 'excel?to=json', 'book.xlsx', (r) => JSON.parse(r.out[0].b)[0].id === '007');
const { unzipSync, strFromU8 } = await import('../vendor/fflate/browser.js'), pdfjs = await import('../vendor/pdf-lib/pdf-lib.esm.min.js');
const pagesOf = async (r) => (await pdfjs.PDFDocument.load(r.out[0].b)).getPageCount();
const deck = await convert('ppt-to-pdf', 'deck.pptx'), all = await convert('ppt-to-pdf', 'deck.pptx', opt('Hidden slides', 'yes'));
check(await pagesOf(deck) === 5 && /Hidden slides left out: 1/.test(deck.err || deck.remark), `PowerPoint to PDF leaves hidden slides out and says so (${deck.err || deck.remark})`); check(await pagesOf(all) === 6, 'hidden slides can be included');
writeFileSync(new URL('./files/.deck.pdf', import.meta.url), deck.out[0].b);
await expect('text of the slides can be read back from the PDF', 'pdf-to-word?to=txt', '.deck.pdf', (r) => { const t = r.out[0].b.toString(); return ['Annual report Überblick', 'words in it, more than fit', 'Ελληνικά 日本語 Привет', 'Cell 3,2', 'North'].every((x) => t.includes(x)) && !t.includes('Secret'); });
await rm(new URL('./files/.deck.pdf', import.meta.url));
await expect('PowerPoint to PNG', 'ppt-to-pdf?to=png', 'deck.pptx', (r) => r.out.length === 5 && r.out.every((o) => magic(o.b, '\x89PNG')));
await expect('PDF to PowerPoint: text, bullets, fonts and colour', 'pdf-to-ppt', 'doc.pdf', (r) => { const z = unzipSync(new Uint8Array(r.out[0].b)), x = strFromU8(z['ppt/slides/slide1.xml']); return r.out[0].name === 'doc.pptx' && />Report title</.test(x) && (x.match(/<a:buChar/g) || []).length === 2 && / b="1"/.test(x) && !/val="000000"\/><\/a:solidFill>[^>]*>[^<]*<[^>]*>[^<]*<[^>]*>[^<]*<\/a:rPr><a:t>Report/.test(x); });
await expect('PDF to PowerPoint, exact look', 'pdf-to-ppt', 'doc.pdf', (r) => { const z = unzipSync(new Uint8Array(r.out[0].b)); return !!z['ppt/media/image1.png'] && !strFromU8(z['ppt/slides/slide1.xml']).includes('<a:t>'); }, opt('Text', 'exact'));
await expect('a scan to PowerPoint says it is only a picture', 'pdf-to-ppt', 'scan.pdf', (r) => /only a picture/.test(r.remark));
await expect('an old .ppt is explained', 'ppt-to-pdf', 'old.ppt', (r) => /old PowerPoint format/.test(r.err));
const opens = async (r, n = 3) => (await pdfjs.PDFDocument.load(r.out[0].b)).getPageCount() === n, pass = (t) => (p) => p.getByLabel('Password of the PDF').fill(t);
for (const [what, f, t] of [['PDF password (new kind)', 'locked.pdf', 'Pässw0rd'], ['PDF password (old kind)', 'locked-old.pdf', 'Pässw0rd'], ['PDF that only blocks printing', 'restricted.pdf', '']]) { const r = await convert('unlock-pdf', f, pass(t)); check(r.out.length === 1 && await opens(r).catch(() => false), `${what} removed ${r.err || ''}`); }
await expect('a wrong password is explained', 'unlock-pdf', 'locked.pdf', (r) => /not the password/.test(r.err), pass('nope'));
await expect('a missing password is explained', 'unlock-pdf', 'locked.pdf', (r) => /needs a password/.test(r.err));
await expect('a PDF without a password is explained', 'unlock-pdf', 'doc.pdf', (r) => /has no password/.test(r.err));
await expect('a damaged PDF is explained', 'unlock-pdf', 'nonsense.pdf', (r) => /not a working PDF/.test(r.err));
await expect('locked PDFs point to the password tool', 'merge-pdf', ['doc.pdf', 'locked.pdf'], (r) => /Remove a PDF password/.test(r.err));
await expect('watermark from Word removed', 'pdf-watermark', 'marked.pdf', (r) => magic(r.out[0].b, '%PDF') && /4 of 4 pages/.test(r.remark));
const clean = await convert('pdf-watermark', 'draft.pdf', async (p) => { await p.getByLabel('What to remove').selectOption('words'); await p.getByLabel('Watermark words').fill('Draft'); });
writeFileSync(new URL('./files/.clean.pdf', import.meta.url), clean.out[0].b);
await expect('only the watermark is gone, the text stays', 'pdf-to-word?to=txt', '.clean.pdf', (r) => { const t = r.out[0].b.toString(); return !t.includes('DRAFT') && t.includes('Quarterly report') && t.split('this is not a draft of anything').length === 61; });
await rm(new URL('./files/.clean.pdf', import.meta.url));
await expect('no watermark is explained', 'pdf-watermark', 'doc.pdf', (r) => /No watermark was found/.test(r.err));
await expect('a watermark in a scan is explained', 'pdf-watermark', 'scan.pdf', (r) => /scans or pictures/.test(r.err));
const { read, flatten } = await import('../js/lib/cad.js');
const drawing = (r, kind) => { const b = r.out[0].b, d = read(new Uint8Array(b).buffer, kind); return { d, names: [...d.modelSpace.entities].map((e) => e.constructor.name), all: [...d.modelSpace.entities], flat: flatten(d) }; };
const plan = (r, kind) => { const { names, all, flat } = drawing(r, kind), c = all.find((e) => e.constructor.name === 'Circle'); return names.length === 14 && c.radius === 20 && all.find((e) => e.constructor.name === 'TextEntity').value === 'Plan Überblick' && !flat.items.some((i) => i.layer === 'Hidden'); };
await expect('DWG to SVG, real size, hidden layer left out', 'cad?from=dwg&to=svg', 'plan.dwg', (r) => { const t = r.out[0].b.toString(); return r.out[0].name === 'plan.svg' && t.includes('Plan Überblick') && t.includes('data-layer="Walls"') && !t.includes('Hidden') && /width="[\d.]+mm"/.test(t); }, opt('Size', 'real'));
await expect('DWG to PDF', 'cad?from=dwg&to=pdf', 'plan.dwg', one('%PDF'));
await expect('DWG to PNG', 'cad?to=png', 'plan.dwg', one('\x89PNG'));
await expect('DWG to DXF', 'cad?from=dwg&to=dxf', 'plan.dwg', (r) => plan(r, 'dxf'));
for (const v of ['2018', '2000']) await expect(`DXF to DWG ${v}`, 'cad?from=dxf&to=dwg', 'plan.dxf', (r) => magic(r.out[0].b, v === '2018' ? 'AC1032' : 'AC1015') && plan(r, 'dwg'), opt('AutoCAD version', v));
await expect('PDF to DWG keeps circles, colours and the 1:100 scale', 'pdf-to-dwg', 'plan.pdf', (r) => { const { all, d } = drawing(r, 'dwg'), c = all.filter((e) => e.constructor.name === 'Circle').sort((a, b) => b.radius - a.radius)[0]; return Math.abs(c.radius - 1739.86) < 0.1 && c.color.getRgb().join() === '0,0,255' && d.header.insUnits === 4 && all.filter((e) => e.constructor.name === 'Hatch').every((e) => e.color.isByLayer || e.color.getRgb().join() === '255,255,0'); }, (p) => p.getByLabel('Drawing scale').fill('100'));
await expect('PDF to DXF', 'pdf-to-dwg?to=dxf', 'plan.pdf', (r) => drawing(r, 'dxf').names.includes('Circle'));
await expect('a damaged drawing is explained', 'cad', 'broken.dwg', (r) => /could not be opened|damaged/.test(r.err));
await expect('a scanned PDF is explained', 'pdf-to-dwg', 'scan.pdf', (r) => /picture or a scan/.test(r.err));
const kinds = (r, kind) => drawing(r, kind).all.reduce((o, e) => { const n = e.constructor.name; o[n] = (o[n] || 0) + 1; return o; }, {}), same = (o, w) => Object.entries(w).every(([k, n]) => o[k] === n);
for (const [to, v] of [['dwg', '2010'], ['dwg', '2000'], ['dxf', '2018']]) await expect(`hand sketch to ${to.toUpperCase()} ${v}`, `sketch?to=${to}`, 'sketch.jpg', (r) => { const { all, d } = drawing(r, to), c = all.filter((e) => e.constructor.name === 'Circle').map((e) => e.radius).sort((a, b) => a - b), a = all.filter((e) => e.constructor.name === 'Arc'); return same(kinds(r, to), { Line: 9, Arc: 2, Circle: 2 }) && d.header.insUnits === 5 && Math.abs(c[1] - 30) < 0.5 && Math.abs(c[0] - 15) < 0.5 && a.every((e) => Math.abs(((e.endAngle - e.startAngle + 4 * Math.PI) % (2 * Math.PI)) - Math.PI) < 0.01) && /9 lines, 2 arcs, 2 circles/.test(r.remark); }, async (p) => { await p.getByLabel('Longest side').fill('250'); await p.getByLabel('Unit', { exact: true }).selectOption('5'); await opt('AutoCAD version', v)(p); });
await expect('hand sketch as flowing lines to DWG', 'sketch?kind=art', 'sketch.jpg', (r) => { const { all, flat } = drawing(r, 'dwg'); return all.length > 4 && all.every((e) => e.constructor.name === 'Spline') && Math.abs(Math.max(flat.box[2] - flat.box[0], flat.box[3] - flat.box[1]) - 200) < 1; });
for (const to of ['dwg', 'dxf']) await expect(`a plan with thick walls to ${to.toUpperCase()}`, `sketch?to=${to}`, 'plan.jpg', (r) => same(kinds(r, to), { Hatch: 1, LwPolyline: 3, Line: 5 }) && /1 wall outline, 5 lines/.test(r.remark));
for (const to of ['dwg', 'dxf']) await expect(`illusion art to ${to.toUpperCase()}`, `sketch?kind=solid&to=${to}`, 'illusion.jpg', (r) => { const n = kinds(r, to); return n.Hatch >= 1 && n.Hatch === +/(\d+) black shape/.exec(r.remark)?.[1] && n.Spline > n.Hatch; });
await expect('illusion art to SVG in real size', 'sketch?kind=solid&to=svg', 'illusion.jpg', (r) => /width="[\d.]+mm"/.test(r.out[0].b) && /fill="#000"/.test(r.out[0].b));
await expect('a scanned PDF as a sketch', 'sketch?kind=art', 'scan.pdf', (r) => r.out.length === 1 || /No drawing/.test(r.err));
await expect('a picture without a drawing is explained', 'sketch', 'broken.jpg', (r) => /could not be opened/.test(r.err));
await expect('make a ZIP', 'zip', ['photo.jpg', 'doc.pdf'], one('PK'));
await expect('open a ZIP', 'zip?from=zip', 'files.zip', (r) => r.out.length === 2);
await expect('WAV to MP3', 'audio?to=mp3', 'tone.wav', (r) => r.out[0].b[0] === 0xff || magic(r.out[0].b, 'ID3'));
await expect('WAV to OGG', 'audio?to=ogg', 'tone.wav', one('OggS'));
await expect('WAV to FLAC', 'audio?to=flac', 'tone.wav', (r) => one('fLaC')(r) || /can’t make FLAC/.test(r.err));
await expect('sound out of a video, cut to one second', 'audio?to=wav', 'clip.webm', (r) => magic(r.out[0].b, 'RIFF') && Math.abs(r.out[0].b.length - 96000 * 1) < 100000, (p) => p.getByLabel('Stop at').fill('0:01'));
await expect('WebM to MP4', 'video?to=mp4', 'clip.webm', (r) => one('ftyp', 4)(r) && !r.out[0].b.includes('vp08'));
await expect('MP4 to MOV', 'video?to=mov', 'clip.mp4', one('ftyp', 4));
await expect('MP4 to MKV', 'video?to=mkv', 'clip.mp4', one('\x1aE\xdf\xa3'));
await expect('shrink a WebM', 'video?to=webm', 'clip.webm', one('\x1aE\xdf\xa3'), opt('File size', 'low'));
await expect('video to GIF', 'video-to-gif', 'clip.webm', one('GIF89a'));
await expect('damaged file is explained', 'image', 'broken.jpg', (r) => /could not be opened/.test(r.err));
}

if (part === 'tools') {
const p = await c.newPage(); watch(p, errs);
const go = async (h) => { await p.goto(URL0 + '#/' + h); await p.waitForTimeout(400); };
await go(''); await p.getByLabel('What do you want to convert?').fill('100 f to c');
check(/37\.77778 °C/.test(await p.locator('.quick').textContent()), 'quick answer for 100 f to c');
await p.keyboard.press('Enter'); await p.locator('.pair').waitFor();
check(await p.locator('.num').nth(1).inputValue() === '37.77777778' && await p.evaluate(() => document.activeElement.tagName) === 'H1', 'Enter opens the converter filled in, focus on the heading');
await p.locator('.num').nth(1).fill('0'); check(await p.locator('.num').nth(0).inputValue() === '32', 'typing in the second box works backwards');
await p.locator('.num').nth(0).fill('-1000'); check(/absolute zero/.test(await p.locator('.status').textContent()), 'impossible temperature is explained');
await go(''); await p.getByRole('link', { name: 'Show all' }).click(); await p.locator('.directory').waitFor(); check(await p.locator('.directory li').count() >= TOOLS.length && await p.evaluate(() => document.activeElement.tagName) === 'H1', 'the button on the front page opens the full list'); await p.goBack(); await p.locator('.ruler').waitFor(); check(await p.locator('.directory').count() === 0, 'the front page itself stays short'); await p.getByRole('link', { name: 'Compare two files' }).click(); await p.locator('.compare').waitFor(); check(true, 'Compare two files opens from the front page');
await go(''); await p.getByLabel('What do you want to convert?').fill('pdf to word'); check(/^PDF to WORD/.test(await p.locator('.hits').textContent()), 'search: pdf to word');
for (const [q, want] of [['watermark remover', 'Remove a PDF watermark'], ['pdf passcode remover', 'Remove a PDF password'], ['unlock pdf', 'Remove a PDF password']]) { await p.getByLabel('What do you want to convert?').fill(q); check((await p.locator('.hits a').allTextContents()).slice(0, 1).join() === want, `search: ${q} (${await p.locator('.hits a').allTextContents()})`); }
await go(''); { // the ruler: hold the pointer at an edge and it slides, up to 500 and back to 0
  const r = await p.locator('.ruler').boundingBox(), val = async () => +(await p.locator('.ruler input').inputValue()), y = r.y + 80;
  await p.mouse.move(r.x + 300, y); await p.mouse.down(); await p.mouse.move(r.x + r.width - 2, y, { steps: 5 }); const a = await val();
  await p.waitForFunction(() => document.querySelector('.ruler input').value === '500' || +document.querySelector('.ruler input').value > 499.4, null, { timeout: 15000 }).catch(() => {}); const b = await val();
  await p.mouse.move(r.x + r.width - 20, y); await p.waitForFunction(() => document.querySelector('.ruler input').value === '500', null, { timeout: 5000 }).catch(() => {}); if (OUT) await p.screenshot({ path: `${OUT}/ruler.png` }); const top = await val();
  await p.mouse.move(r.x + 20, y); await p.waitForFunction(() => document.querySelector('.ruler input').value === '0', null, { timeout: 15000 }).catch(() => {}); const zero = await val(); await p.mouse.up(); await p.mouse.move(r.x + 400, y);
  check(a < 40 && b > 499 && top === 500 && zero === 0 && await val() === 0, `ruler slides from 0 to 500 and back (${[a, b, top, zero]})`);
  await p.locator('.ruler input').focus(); await p.keyboard.press('End'); const n = await p.locator('.needle').boundingBox(); check(await val() === 500 && n.x < r.x + r.width && n.x > r.x, 'ruler works with the keyboard and stays in view');
}
{ await go('all'); await go(''); await p.waitForFunction(() => +document.querySelector('.ruler input')?.value === 10); const c = async () => p.locator('.car').boundingBox(), a = await c(); // the car
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down(); await p.mouse.move(a.x + a.width / 2 + 230, a.y + 20, { steps: 6 }); await p.mouse.up(); const b = await c(), v = +(await p.locator('.ruler input').inputValue());
  check(Math.abs(b.x - a.x - 230) < 4 && v > 14 && v < 18, `dragging the car moves the pointer (${[b.x - a.x, v]})`);
  const word = () => p.locator('.have .on').textContent(), w = await word(); await p.waitForFunction((x) => document.querySelector('.have .on').textContent !== x, w); check(true, 'the heading changes');
  { const c2 = await p.context().browser().newContext(), q = await c2.newPage(); await q.route('**/js/app.js', async (r) => { await new Promise((f) => setTimeout(f, 2500)); await r.continue(); }); // slow internet
    await q.goto(p.url().split('#')[0], { waitUntil: 'commit' }); await q.waitForTimeout(1300); const early = await q.locator('h1').innerText(), seen = await q.locator('h1').isVisible(); await q.locator('.have').waitFor(); check(early === 'Convert anything' && seen && await q.locator('h1').count() === 1, 'slow internet shows "Convert anything" until the page is ready'); await c2.close(); }
  { const c2 = await p.context().browser().newContext(), q = await c2.newPage(); await q.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { effectiveType: '2g' } })); await q.goto(p.url().split('#')[0]); await q.locator('.car').waitFor(); check(await q.locator('h1').innerText() === 'Convert anything' && await q.locator('.have').count() === 0, 'a 2G connection keeps the plain heading'); await c2.close(); } check(await p.getByRole('heading', { level: 1, name: 'Convert anything' }).count() === 1, 'the heading has one steady name'); }
{ const was = p.viewportSize(), out = []; await go(''); for (const [width, height] of [[820, 1180], [1024, 1366], [1180, 820], [768, 1024], [1920, 1080], [390, 844]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(150); out.push(await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); return Math.round((r('.hero h1').top - r('header').bottom) - (r('.car').top - r('.start').bottom)); })); }
  check(out.every((d) => Math.abs(d) <= 24), `title and search sit in the middle of the white space on iPads, computers and phones (${out})`); await p.setViewportSize(was); }
{ await go(''); const y = async () => (await p.locator('h1').boundingBox()).y, a = await y(); await p.locator('#menu-btn').click(); check(await y() === a && await p.locator('#menu a').first().isVisible(), 'the menu opens without moving the page'); await p.mouse.click(300, 500); check(!await p.locator('#menu').isVisible(), 'a click outside closes the menu'); }
await go('size?h=250&unit=cm'); check(/1\.5 times as tall/.test(await p.locator('.answer').textContent()) && await p.locator('.sizes svg svg').count() === 2, 'size next to a person');
await p.getByLabel('Height', { exact: true }).fill('5 ft 7 in'); await p.getByLabel('Also show').selectOption('car'); check(/as tall as the person/.test(await p.locator('.answer').textContent()) && /Car/.test(await p.locator('.sizes').textContent()), 'feet and inches, and a chosen object');
{ const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save as a picture' }).click()]); const b = readFileSync(await d.path()); check(magic(b, '\x89PNG') && b.length > 8000, 'size comparison saved as a picture'); if (OUT) writeFileSync(`${OUT}/size.png`, b); }
await p.getByLabel('Person’s height in').selectOption('ft'); check(await p.getByLabel('Feet', { exact: true }).inputValue() === '5' && await p.getByLabel('Inches', { exact: true }).inputValue() === '7' && !await p.getByLabel('Centimetres', { exact: true }).isVisible(), 'person’s height carries over to feet'); await p.getByLabel('Feet', { exact: true }).fill('6'); await p.getByLabel('Inches', { exact: true }).fill('2'); check(/6 ft 2 in.*188 cm/.test(await p.locator('.sizes').textContent()), 'person’s height in feet and in centimetres');
await p.getByLabel('Height', { exact: true }).fill('abc'); check(/write a size/.test(await p.locator('.status').first().textContent()), 'a wrong size is explained');
await go('currency?v=100&from=USD&to=INR'); check(await p.locator('.pair .num').nth(1).inputValue() === '8000', 'currency (with made-up rates)');
await go('data-format?from=json&to=xml'); check(/<name>Asha<\/name>/.test(await p.locator('textarea').nth(1).inputValue()), 'JSON to XML');
await p.getByRole('button', { name: 'Swap' }).click(); await p.waitForTimeout(200); check(/"name": "Asha"/.test(await p.locator('textarea').nth(1).inputValue()), 'XML back to JSON');
await go('markdown'); await p.locator('textarea').first().fill('# T\n\n1. a\n2. b\n   - c\n\n**x** [l](https://example.com)\n\n```\ncode  here\n```\n\n| q | w |\n|---|---|\n| 1 | 2 |\n\n<img src=x onerror=alert(1)>');
const [doc] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save as Word' }).click()]); if (OUT) await doc.saveAs(`${OUT}/markdown.docx`); check(true, 'Markdown to Word');
await go('encode'); check(await p.locator('textarea').nth(1).inputValue() === 'SGVsbG8sIHdvcmxkIQ==', 'text to Base64');
await go('time-zones'); check(await p.locator('tbody tr').count() >= 4, 'time zones');
await go('colour'); await p.getByLabel('Colour code or name').fill('tomato'); check(/#ff6347/.test(await p.locator('table').textContent()), 'colour by name');
await go('qr'); const [qr] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download PNG' }).click()]); if (OUT) await qr.saveAs(`${OUT}/qr.png`); check(true, 'QR code');
await go('word?to=pdf'); await p.evaluate(() => { window.printed = 0; new MutationObserver(() => { const f = document.getElementById('print-frame'); if (f) f.addEventListener('load', () => { window.printed = f.contentDocument.body.textContent; }); }).observe(document.body, { childList: true }); });
await p.locator('input[type=file]').setInputFiles(F('doc.docx')); await p.locator('.filetool .btn.main').click(); await p.waitForTimeout(2500); check(/Report title/.test(await p.evaluate(() => window.printed)), 'Word to PDF opens the print view');

const off = await browser.newContext(), q = await off.newPage(); await q.goto(URL0); await q.evaluate(() => navigator.serviceWorker.ready); await q.waitForTimeout(500); await off.setOffline(true); await q.goto(URL0 + 'length-converter/?v=3&from=ft&to=m').catch(() => {}); await q.locator('.pair').waitFor({ timeout: 5000 }).then(async () => check(await q.locator('.num').nth(1).inputValue() === '0.9144' && q.url().includes('/length-converter/?v=3'), 'works offline, also on a page that was never opened'), () => check(false, 'works offline'));
{ await p.goto(URL0 + '#/length?v=3&from=ft&to=m'); await p.locator('.pair').waitFor(); check(p.url() === URL0 + 'length-converter/?v=3&from=ft&to=m' && await p.locator('.num').nth(1).inputValue() === '0.9144', 'an old link still works and shows the new address');
  await p.evaluate(() => { window.same = true; }); await p.locator('.side-nav').getByRole('link', { name: 'Area', exact: true }).click(); await p.waitForURL('**/area-converter/'); await p.locator('.about table').first().waitFor(); check(await p.evaluate(() => window.same) && /^Area converter/.test(await p.title()) && await p.locator('h1').innerText() === 'Area', 'links change the address without loading everything again'); await p.goBack(); await p.waitForURL('**/length-converter/?*'); check(await p.locator('h1').innerText() === 'Length and distance', 'the back button works');
  const cx = await browser.newContext({ javaScriptEnabled: false }), z = await cx.newPage(); await z.goto(URL0 + 'hand-sketch-to-dwg/'); check(await z.locator('h1').innerText() === 'Hand sketch to DWG or DXF' && await z.locator('.about li').count() === 4 && await z.locator('main a').count() > 15, 'search engines can read a page without running it'); await cx.close(); }
}

if (part === 'compare') {
  const { unzipSync, zipSync, strToU8, strFromU8 } = await import('../vendor/fflate/browser.js'), lib = await import('../vendor/pdf-lib/pdf-lib.esm.min.js');
  const edit = (name, file, f) => { const z = unzipSync(new Uint8Array(readFileSync(F(name)))); for (const k of Object.keys(z)) if (file.test(k)) z[k] = strToU8(f(strFromU8(z[k]))); return { name: `new-${name}`, mimeType: '', buffer: Buffer.from(zipSync(z)) }; };
  const text = (name, t) => ({ name, mimeType: '', buffer: Buffer.from(t) });
  async function pair(what, a, b, test, { width = 1280, act, before } = {}) {
    const x = await context({ viewport: { width, height: 850 } }), p = await x.newPage(); watch(p, errs); await p.goto(`${URL0}#/compare`); await p.locator('.compare').waitFor();
    for (const [i, f] of [a, b].entries()) await p.locator('input[type=file]').nth(i).setInputFiles(typeof f === 'string' ? F(f) : f);
    await before?.(p); await p.getByRole('button', { name: 'Compare', exact: true }).click(); await p.waitForFunction(() => document.querySelector('.results:not([hidden])') || document.querySelector('.compare .status.bad'), null, { timeout: 40000 });
    const r = { p, err: (await p.locator('.compare .status.bad').allTextContents())[0], title: (await p.locator('.results h2').allTextContents())[0], facts: (await p.locator('.facts').allTextContents()).join(), all: (await p.locator('.results').textContent()), list: await p.locator('.changes button').allTextContents() }; let ok = false, why = '';
    try { ok = await test(r); await act?.(p); } catch (e) { why = e.message.split('\n')[0]; ok = false; }
    if (!r.err) { await p.evaluate(readFileSync(axe, 'utf8') + ';0'); const v = await p.evaluate(async () => ({ v: (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] })).violations.map((q) => `${q.id}: ${q.nodes[0].target} ${q.nodes[0].failureSummary.slice(0, 160)}`), wide: document.documentElement.scrollWidth - innerWidth })); if (v.v.length || v.wide > 0) { ok = false; why += JSON.stringify(v); } }
    if (OUT) await p.screenshot({ path: `${OUT}/compare-${what.replace(/\W+/g, '-')}.png`, fullPage: true });
    check(ok && !/undefined|\[object|NaN/.test(r.all), `compare: ${what}${ok ? '' : ` ${why} ${JSON.stringify([r.err, r.title, r.facts, r.list])}`}`); await x.close();
  }
  const pdf = await lib.PDFDocument.load(readFileSync(F('doc.pdf'))), cover = pdf.insertPage(0, [400, 500]); cover.drawText('A new first page', { x: 40, y: 300 }); pdf.getPage(1).drawRectangle({ x: 300, y: 100, width: 60, height: 40 }); const pdf2 = text('new.pdf', await pdf.save());
  const six = (r) => r.title === '6 changes' && /1 added, 1 removed, 4 changed/.test(r.facts) && ['Added.*length 50 m, layer Walls', 'Removed.*length 100 m', 'Block “DOOR”: moved by 10, 0', 'was “Plan Überblick”, now “Plan Überblick B”', 'radius was 20, now 25', 'colour or line style'].every((t) => r.list.some((l) => new RegExp(t).test(l)));
  const jobs = [
    ['two DWG drawings', 'plan.dwg', 'plan-new.dwg', six, { act: async (p) => {
      await p.locator('.changes button').nth(3).click(); if (await p.locator('.changes [aria-current]').count() !== 1) throw new Error('not marked');
      for (const n of ['Next change', 'Only changes', 'Old', 'New', 'All', 'Zoom in', 'Show all', 'Next change']) await p.getByRole('button', { name: n, exact: true }).click();
      await p.locator('.stage').focus(); for (const k of ['ArrowLeft', '+', '-', '0']) await p.keyboard.press(k);
      const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save as a picture' }).click()]); if (!magic(readFileSync(await d.path()), '\x89PNG')) throw new Error('no picture');
      const [t] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save the list of changes' }).click()]); if (!/radius was 20, now 25/.test(readFileSync(await t.path()))) throw new Error('no list');
    } }],
    ['DXF with DWG on a phone', 'plan.dxf', 'plan-new.dwg', six, { width: 360 }],
    ['DWG saved as DXF has no changes', 'plan.dwg', 'plan.dxf', (r) => r.title === 'No changes in the drawing'],
    ['the same file twice', 'plan.dwg', 'plan.dwg', (r) => r.title === 'No changes' && /exactly the same/.test(r.facts)],
    ['a drawing with a PDF is explained', 'plan.dwg', 'plan.pdf', (r) => /change this drawing to PDF/.test(r.err)],
    ['a damaged drawing is explained', 'plan.dwg', 'broken.dwg', (r) => /^New drawing: /.test(r.err)],
    ['old Word files are explained', text('a.doc', 'x'), 'doc.docx', (r) => /save it as \.docx/.test(r.err)],
    ['PDF with a page put in front', 'doc.pdf', pdf2, (r) => /^2 of 2 pages changed/.test(r.title) && /1 changed place, 1 page added/.test(r.facts) && /A new first page/.test(r.all), { act: async (p) => { await p.getByRole('button', { name: 'Next changed page' }).click(); await p.locator('.legend').waitFor(); await p.getByRole('button', { name: 'Next change', exact: true }).click(); } }],
    ['pictures', 'clear.png', 'photo.png', (r) => /place/.test(r.title)],
    ['PowerPoint', 'deck.pptx', edit('deck.pptx', /slides\/slide1\.xml$/, (x) => x.replace('Annual report', 'Yearly report')), (r) => /^1 of 6 slides changed/.test(r.title) && /Yearly/.test(r.all)],
    ['Word', 'doc.docx', edit('doc.docx', /word\/document\.xml$/, (x) => x.replace('Report title', 'Report heading')), async (r) => /^1 line added, 1 removed/.test(r.title) && (await r.p.locator('ins').allTextContents()).join() === 'heading'],
    ['Word with PDF', 'doc.docx', 'doc.pdf', (r) => /two types of file/.test(r.facts)],
    ['Excel', 'book.xlsx', edit('book.xlsx', /sheet1\.xml$|sharedStrings\.xml$/, (x) => x.replace('<v>1.5</v>', '<v>2.5</v>')), async (r) => r.title === '1 change' && (await r.p.locator('td.edit').allTextContents()).join() === '1.5 2.5'],
    ['CSV on a phone', text('a.csv', 'id,name\n1,Tea\n2,Milk\n3,Rice'), text('b.csv', 'id,unit,name\n1,g,Tea\n2,l,Curd\n4,g,Dal'), (r) => r.title === '4 changes', { width: 360 }],
    ['code, with folded lines', text('a.js', Array.from({ length: 60 }, (_, i) => `let v${i} = ${i};`).join('\n')), text('b.js', Array.from({ length: 60 }, (_, i) => (i === 30 ? 'let v30 = 99;' : `let v${i} = ${i};`)).join('\r\n')), async (r) => r.title === '1 line added, 1 removed' && (await r.p.locator('ins').allTextContents()).join() === '99', { act: async (p) => { await p.getByRole('button', { name: /unchanged lines/ }).first().click(); await p.getByRole('button', { name: 'One column' }).click(); } }],
    ['spaces can be ignored', text('a.txt', 'one  two\n'), text('b.txt', 'one two \n'), (r) => r.title === 'No changes in the text', { before: (p) => p.getByLabel('Ignore spaces').check() }],
    ['unknown files', 'files.zip', 'tone.wav', (r) => r.title === 'These files are different'],
  ];
  const next = async () => { for (let j; (j = jobs.shift());) await pair(...j).catch((e) => check(false, `compare: ${j[0]} ${e.message.split('\n')[0]}`)); }; await Promise.all([next(), next(), next()]);
}
check(!errs.length, `no console errors ${errs.slice(0, 5).join(' | ')}`);
console.log(bad ? `\n${bad} failed` : '\nAll passed'); await browser.close(); server.close(); process.exit(bad ? 1 : 0);
