import { h, field, select, notes, fileTool, textTool, textBlob, baseName, ext, save, status, message, toast } from '../ui.js';
import { openImage, toCanvas, encode, dims } from '../lib/imagefile.js';
import { parseCSV, toCSV, rowsToObjects, dataToRows } from '../lib/data.js';

const IMG = ['png', 'jpg', 'jpeg', 'jfif', 'webp', 'gif', 'bmp', 'svg', 'heic', 'heif', 'avif', 'ico'];
const IMG_ACCEPT = 'image/*,.heic,.heif';
const breathe = () => new Promise((r) => setTimeout(r)); // lets the page redraw between files
const stopIf = (s) => { if (s.aborted) throw new DOMException('', 'AbortError'); };
const pixels = (t, name) => { if (!t.trim()) return 0; const n = Number(t); if (!Number.isInteger(n) || n < 1 || n > 16384) throw new Error(`Enter a ${name} from 1 to 16384 pixels, or leave it empty.`); return n; };

export function image(root, tool, params) {
  const off = fileTool(root, {
    accept: IMG_ACCEPT, exts: IMG, mime: /^image\//, multiple: true, compare: true, what: 'JPG, PNG, WebP, HEIC, GIF, SVG, AVIF, BMP or ICO.',
    options: [
      { id: 'to', label: 'Change to', type: 'select', alias: { jpeg: 'jpg' }, value: 'jpg', options: [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP'], ['gif', 'GIF'], ['bmp', 'BMP'], ['ico', 'ICO (website icon)']] },
      { id: 'quality', label: 'Quality', type: 'range', min: 10, max: 100, step: 5, value: 85, unit: '%', show: (v) => /jpg|webp/.test(v.to) },
      { id: 'width', label: 'Width in pixels', mode: 'numeric', placeholder: 'Same', show: (v) => v.to !== 'ico' },
      { id: 'height', label: 'Height in pixels', mode: 'numeric', placeholder: 'Same', show: (v) => v.to !== 'ico' },
      { id: 'icon', label: 'Icon size', type: 'select', value: '256', options: ['16', '32', '48', '64', '128', '256'].map((s) => [s, `${s} × ${s}`]), show: (v) => v.to === 'ico' },
    ],
    async run(files, v, { progress, signal }) {
      const width = pixels(v.width, 'width'), height = pixels(v.height, 'height'), out = [];
      for (const [i, f] of files.entries()) {
        stopIf(signal); progress(i / files.length, `Picture ${i + 1} of ${files.length}…`); await breathe();
        const img = await openImage(f);
        const c = v.to === 'ico' ? toCanvas(img, { width: +v.icon, height: +v.icon, contain: true }) : toCanvas(img, { width, height, contain: !!(width && height), fill: /jpg|bmp/.test(v.to) ? '#fff' : null });
        img.close?.();
        out.push({ name: `${baseName(f.name)}.${v.to}`, blob: await encode(c, v.to, v.quality / 100) });
      }
      return out;
    },
  }, params);
  root.append(notes('To make a photo smaller, choose JPG or WebP and lower the quality or the width.', 'Fill in only the width or only the height to keep the shape. With both, the picture is fitted inside.', 'JPG and BMP have no see-through areas, so those turn white. Only the first frame of a moving GIF is kept.', 'Location and camera details stored in the photo are removed.'));
  return off;
}

const PAPER = { a4: [595.28, 841.89], letter: [612, 792] };
export function imagesToPdf(root, tool, params) {
  const off = fileTool(root, {
    accept: IMG_ACCEPT, exts: IMG, mime: /^image\//, multiple: true, order: true, action: 'Make PDF', what: 'They become pages in the order shown.',
    options: [
      { id: 'size', label: 'Page size', type: 'select', value: 'a4', options: [['a4', 'A4'], ['letter', 'US Letter'], ['fit', 'Same size as each picture']] },
      { id: 'margin', label: 'Margin', type: 'select', value: '24', options: [['0', 'None'], ['24', 'Small'], ['54', 'Large']], show: (v) => v.size !== 'fit' },
    ],
    async run(files, v, { progress, signal }) {
      const { PDFDocument } = await import('../../vendor/pdf-lib/pdf-lib.esm.min.js');
      const doc = await PDFDocument.create();
      for (const [i, f] of files.entries()) {
        stopIf(signal); progress(i / files.length, `Picture ${i + 1} of ${files.length}…`); await breathe();
        const img = await openImage(f), keep = /png|svg|gif|ico|webp/.test(ext(f.name));
        const c = toCanvas(img, keep ? {} : { fill: '#fff' }), blob = await encode(c, keep ? 'png' : 'jpg', 0.92); img.close?.();
        const e = await doc[keep ? 'embedPng' : 'embedJpg'](await blob.arrayBuffer());
        let [W, H] = PAPER[v.size] || [e.width * 0.75, e.height * 0.75];
        if (PAPER[v.size] && e.width > e.height) [W, H] = [H, W];
        const m = PAPER[v.size] ? +v.margin : 0, k = Math.min((W - 2 * m) / e.width, (H - 2 * m) / e.height);
        doc.addPage([W, H]).drawImage(e, { x: (W - e.width * k) / 2, y: (H - e.height * k) / 2, width: e.width * k, height: e.height * k });
      }
      return [{ name: files.length === 1 ? `${baseName(files[0].name)}.pdf` : 'pictures.pdf', blob: new Blob([await doc.save()], { type: 'application/pdf' }) }];
    },
  }, params);
  root.append(notes('Wide pictures get a sideways page.', 'Use the Up and Down buttons to change the order.'));
  return off;
}

export function imageToBase64(root, tool, params) {
  return fileTool(root, {
    accept: IMG_ACCEPT, exts: IMG, what: 'Best for small pictures and icons.',
    options: [{ id: 'as', label: 'Write it as', type: 'select', value: 'uri', options: [['uri', 'Data URI'], ['css', 'CSS background'], ['html', 'HTML image'], ['raw', 'Base64 only']] }],
    async run([f], v) {
      if (f.size > 1e7) throw new Error('This picture is over 10 MB, which is too big to paste as text. Make it smaller with the image converter first.');
      const uri = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(f); });
      const text = { uri, css: `background-image: url("${uri}");`, html: `<img src="${uri}" alt="">`, raw: uri.split(',')[1] }[v.as];
      return [{ name: `${baseName(f.name)}.txt`, blob: textBlob(text), text }];
    },
  }, params);
}

/* ---------- PDF ---------- */
export async function openPdf(file, signal, more) {
  const lib = await import('../../vendor/pdfjs/pdf.min.mjs');
  const at = (p) => new URL(`../../vendor/pdfjs/${p}`, import.meta.url).href;
  lib.GlobalWorkerOptions.workerSrc = at('pdf.worker.min.mjs');
  const task = lib.getDocument({ data: await file.arrayBuffer(), cMapUrl: at('cmaps/'), cMapPacked: true, standardFontDataUrl: at('standard_fonts/'), wasmUrl: at('wasm/'), iccUrl: at('iccs/'), isEvalSupported: false, ...more });
  signal.addEventListener('abort', () => task.destroy());
  task.onPassword = (again, why) => {
    askPassword(file.name, why === 2).then((p) => (p === null ? task.destroy() : again(p)));
  };
  try { return await task.promise; } catch (e) {
    if (e.name === 'InvalidPDFException') throw new Error(`${file.name} is not a working PDF. It may be damaged.`);
    throw task.destroyed ? new Error('This PDF needs a password.') : e;
  }
}
function askPassword(name, wrong) {
  return new Promise((ok) => {
    const p = h('input', { type: 'password', autocomplete: 'off' });
    const d = h('dialog', { 'aria-label': 'PDF password' }, h('form', { method: 'dialog' }, h('p', {}, wrong ? 'That password didn’t work. Try again.' : `${name} is locked.`), field('Password', p),
      h('div', { class: 'row' }, h('button', { class: 'btn main', value: 'ok' }, 'Open'), h('button', { class: 'btn', value: 'no', formnovalidate: true }, 'Cancel'))));
    d.addEventListener('close', () => { ok(d.returnValue === 'ok' ? p.value : null); d.remove(); });
    document.body.append(d); d.showModal(); p.focus();
  });
}
// "1-3, 5, 8-" -> [0, 1, 2, 4, 7, ...]
export function pageList(text, count) {
  if (!text.trim()) return Array.from({ length: count }, (_, i) => i);
  const out = [];
  for (const part of text.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)?\s*([-–])?\s*(\d+)?$/);
    if (!m || (!m[1] && !m[3])) throw new Error(`“${part}” is not a page or a range. Write pages like 1-3, 5.`);
    const a = +(m[1] || 1), b = m[2] ? +(m[3] || count) : a;
    if (a < 1 || a > count || b > count || b < 1) throw new Error(`This PDF has ${count} page${count === 1 ? '' : 's'}, so “${part}” is out of range.`);
    for (let i = a; a <= b ? i <= b : i >= b; i += a <= b ? 1 : -1) out.push(i - 1);
  }
  return out;
}
const PAGES = { id: 'pages', label: 'Pages', placeholder: 'All', hint: 'For example 1-3, 5' };
const PDF = { accept: '.pdf,application/pdf', exts: ['pdf'], mime: /pdf$/ };

export function pdfToImages(root, tool, params) {
  return fileTool(root, {
    ...PDF, what: 'Each page becomes a picture.',
    options: [{ id: 'to', label: 'Picture type', type: 'select', value: 'png', alias: { jpeg: 'jpg' }, options: [['png', 'PNG (sharpest)'], ['jpg', 'JPG (smaller)'], ['webp', 'WebP (smallest)']] },
      { id: 'dpi', label: 'Detail', type: 'select', value: '150', options: [['96', 'Screen (96 dpi)'], ['150', 'Good (150 dpi)'], ['300', 'Print (300 dpi)']] }, PAGES],
    async run([f], v, { progress, signal }) {
      const doc = await openPdf(f, signal), pages = pageList(v.pages, doc.numPages), out = [];
      try {
        for (const [i, n] of pages.entries()) {
          stopIf(signal); progress(i / pages.length, `Page ${i + 1} of ${pages.length}…`);
          const p = await doc.getPage(n + 1); let vp = p.getViewport({ scale: v.dpi / 72 });
          const big = Math.max(vp.width, vp.height); if (big > 12000) vp = p.getViewport({ scale: v.dpi / 72 * 12000 / big });
          const c = h('canvas', { width: Math.ceil(vp.width), height: Math.ceil(vp.height) });
          await p.render({ canvas: c, viewport: vp, background: '#fff' }).promise;
          out.push({ name: `${baseName(f.name)}-page-${String(n + 1).padStart(String(doc.numPages).length, '0')}.${v.to}`, blob: await encode(c, v.to, 0.9) });
          c.width = c.height = 0; p.cleanup();
        }
      } finally { doc.loadingTask.destroy(); }
      return out;
    },
  }, params);
}

// Puts loose pieces of PDF text back into lines and paragraphs.
export function paragraphs(items) {
  const lines = []; let cur = null;
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const x = it.transform[4], y = it.transform[5], size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10;
    if (cur && it.str && Math.abs(y - cur.y) > size * 0.5) cur = null;
    if (it.str) {
      if (!cur) lines.push(cur = { y, x, end: x, size, text: '' });
      if (x - cur.end > size * 0.2 && cur.text && !/\s$/.test(cur.text) && !/^\s/.test(it.str)) cur.text += x - cur.end > size * 2.5 ? '\t' : ' ';
      cur.text += it.str; cur.end = x + it.width; cur.size = Math.max(cur.size, size);
    }
    if (it.hasEOL) cur = null;
  }
  const rows = lines.filter((l) => l.text.trim());
  const body = rows.map((l) => l.size).sort((a, b) => a - b)[Math.floor(rows.length / 2)] || 10, right = Math.max(...rows.map((l) => l.end), 0);
  const out = [];
  rows.forEach((l, i) => {
    const p = rows[i - 1], gap = p ? p.y - l.y : 1e9, t = l.text.trim(), last = out[out.length - 1];
    const joined = last && gap > 0 && gap < l.size * 1.65 && Math.abs(p.size - l.size) < 1 && p.end > right - (right * 0.2) && !/^([•◦▪●–-]|\d+[.)])\s/.test(t) && !/\t/.test(t + last.text);
    if (joined) last.text = /[a-z]-$/.test(last.text) && /^[a-z]/.test(t) ? last.text.slice(0, -1) + t : `${last.text} ${t}`;
    else out.push({ text: t, h: t.length < 120 && (l.size > body * 1.6 ? 1 : l.size > body * 1.2 ? 2 : 0) });
  });
  return out;
}
export function pdfToText(root, tool, params) {
  const off = fileTool(root, {
    ...PDF, what: 'It must hold real text, not scanned pictures.',
    options: [{ id: 'to', label: 'Change to', type: 'select', value: 'docx', alias: { word: 'docx', doc: 'docx', text: 'txt' }, options: [['docx', 'Word (DOCX)'], ['txt', 'Plain text']] }, PAGES],
    async run([f], v, { progress, signal, note }) {
      const doc = await openPdf(f, signal), pages = pageList(v.pages, doc.numPages), all = []; let blank = 0;
      try {
        for (const [i, n] of pages.entries()) {
          stopIf(signal); progress(i / pages.length, `Page ${i + 1} of ${pages.length}…`);
          const p = paragraphs((await (await doc.getPage(n + 1)).getTextContent()).items); if (!p.length) blank++; all.push(p);
        }
      } finally { doc.loadingTask.destroy(); }
      if (blank === pages.length) throw new Error('There is no text in this PDF. It is probably a scan, and this site can’t read text from pictures.');
      if (blank) note(`${blank} page${blank > 1 ? 's have' : ' has'} no text and may be scanned.`);
      const text = all.map((p) => p.map((x) => x.text).join('\n\n')).join('\n\n');
      if (v.to === 'txt') return [{ name: `${baseName(f.name)}.txt`, blob: textBlob(text), text }];
      const { htmlToDocx } = await import('../lib/docx.js');
      const body = h('div', {}, all.map((p, i) => p.map((x, j) => h(x.h ? `h${x.h}` : 'p', !j && i && !x.h ? { class: 'page' } : {}, x.text))));
      return [{ name: `${baseName(f.name)}.docx`, blob: htmlToDocx(body), text }];
    },
  }, params);
  root.append(notes('This takes out the words and guesses the headings and paragraphs. Pictures, columns, tables and colours are not kept.', 'Always check the result against the original before you rely on it.'));
  return off;
}

async function loadLib(f) {
  const { PDFDocument, EncryptedPDFError } = await import('../../vendor/pdf-lib/pdf-lib.esm.min.js');
  try { return [await PDFDocument.load(await f.arrayBuffer()), PDFDocument]; } catch (e) { throw new Error(e instanceof EncryptedPDFError || /encrypted/i.test(e.message) ? `${f.name} is locked with a password. Use “Remove a PDF password” first.` : `${f.name} is not a working PDF. It may be damaged.`); }
}
const pdfBlob = async (d) => new Blob([await d.save()], { type: 'application/pdf' });
export function mergePdf(root, tool, params) {
  const off = fileTool(root, {
    ...PDF, multiple: true, order: true, min: 2, action: 'Merge', what: 'Add at least two PDFs.',
    async run(files, v, { progress, signal }) {
      const { PDFDocument } = await import('../../vendor/pdf-lib/pdf-lib.esm.min.js'), out = await PDFDocument.create();
      for (const [i, f] of files.entries()) { stopIf(signal); progress(i / files.length, `File ${i + 1} of ${files.length}…`); await breathe(); const [d] = await loadLib(f); (await out.copyPages(d, d.getPageIndices())).forEach((p) => out.addPage(p)); }
      return [{ name: 'merged.pdf', blob: await pdfBlob(out) }];
    },
  }, params);
  root.append(notes('Use Up and Down to change the order.', 'Bookmarks are not carried over, and form fields may stop working.'));
  return off;
}
export function splitPdf(root, tool, params) {
  return fileTool(root, {
    ...PDF, action: 'Make PDF', what: 'Your original file is not changed.',
    options: [{ id: 'how', label: 'What to do', type: 'select', value: 'keep', options: [['keep', 'Keep these pages in one PDF'], ['each', 'Save each page as its own PDF'], ['drop', 'Remove these pages']] }, PAGES,
      { id: 'turn', label: 'Turn the pages', type: 'select', value: '0', options: [['0', 'Leave as they are'], ['90', 'Quarter turn right'], ['270', 'Quarter turn left'], ['180', 'Upside down']] }],
    async run([f], v, { progress, signal }) {
      const [src, PDFDocument] = await loadLib(f), { degrees } = await import('../../vendor/pdf-lib/pdf-lib.esm.min.js');
      if (v.how === 'drop' && !v.pages.trim()) throw new Error('Write which pages to remove.');
      let pages = pageList(v.pages, src.getPageCount());
      if (v.how === 'drop') { const gone = new Set(pages); pages = src.getPageIndices().filter((i) => !gone.has(i)); if (!pages.length) throw new Error('That would remove every page.'); }
      const make = async (list) => { const d = await PDFDocument.create(); (await d.copyPages(src, list)).forEach((p) => { d.addPage(p); p.setRotation(degrees((p.getRotation().angle + +v.turn) % 360)); }); return pdfBlob(d); };
      if (v.how !== 'each') return [{ name: `${baseName(f.name)}-pages.pdf`, blob: await make(pages) }];
      const out = [];
      for (const [i, n] of pages.entries()) { stopIf(signal); progress(i / pages.length, `Page ${i + 1} of ${pages.length}…`); out.push({ name: `${baseName(f.name)}-page-${n + 1}.pdf`, blob: await make([n]) }); }
      return out;
    },
  }, params);
}

function unlock(bytes, password, signal) {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('../lib/qpdf-worker.js', import.meta.url)), end = (f, x) => { w.terminate(); f(x); };
    signal.addEventListener('abort', () => end(no, new DOMException('', 'AbortError')));
    w.onmessage = ({ data }) => end(ok, data); w.onerror = () => end(ok, { state: 'failed' }); w.postMessage({ bytes, password }, [bytes.buffer]);
  });
}
export function unlockPdf(root, tool, params) {
  const off = fileTool(root, {
    ...PDF, multiple: true, action: 'Remove password', what: 'Your original file is not changed.',
    options: [{ id: 'password', label: 'Password of the PDF', type: 'password', hint: 'Leave empty if the PDF opens without one but blocks printing or copying' }],
    async run(files, v, { progress, signal, note }) {
      const out = [];
      for (const [i, f] of files.entries()) {
        progress(i / files.length, files.length > 1 ? `File ${i + 1} of ${files.length}…` : 'Unlocking…');
        const r = await unlock(new Uint8Array(await f.arrayBuffer()), v.password, signal);
        if (r.state === 'open') { if (files.length === 1) throw new Error(`${f.name} has no password, so there is nothing to remove.`); note(`${f.name} has no password.`); continue; }
        if (r.state === 'wrong') throw new Error(v.password ? `That is not the password for ${f.name}. Check capital letters and try again.` : `${f.name} needs a password to open. Type it above. This tool cannot find a password you don’t know.`);
        if (r.state !== 'done') throw new Error(r.state === 'damaged' ? `${f.name} is not a working PDF. It may be damaged.` : 'Part of this converter could not be loaded. Check your internet connection and try again.');
        out.push({ name: `${baseName(f.name)}-unlocked.pdf`, blob: new Blob([r.out], { type: 'application/pdf' }) });
      }
      return out;
    },
  }, params);
  root.append(notes('You need to know the password. This tool does not guess or break passwords.', 'The new copy opens without a password, so keep it somewhere safe.', 'Signatures in the PDF may no longer count as valid in the new copy.', 'Use it only for files that are yours or that you are allowed to unlock.'));
  return off;
}
export function pdfWatermark(root, tool, params) {
  const off = fileTool(root, {
    ...PDF, action: 'Remove watermark', what: 'Your original file is not changed.',
    options: [{ id: 'how', label: 'What to remove', type: 'select', value: 'auto', options: [['auto', 'Find the watermark for me'], ['words', 'Only the words I type'], ['pictures', 'Also pictures on every page, such as logos']] },
      { id: 'words', label: 'Watermark words', placeholder: 'DRAFT', hint: 'Exactly as they appear on the page', show: (v) => v.how === 'words' }],
    async run([f], v, { progress, note }) {
      if (v.how === 'words' && !/[\p{L}\p{N}]/u.test(v.words)) throw new Error('Type the words of the watermark.');
      const [doc] = await loadLib(f), lib = await import('../../vendor/pdf-lib/pdf-lib.esm.min.js'), { removeWatermarks } = await import('../lib/watermark.js');
      progress(0.3, 'Looking for the watermark…'); await breathe();
      const r = removeWatermarks(doc, lib, { words: v.how === 'words' ? v.words : '', pictures: v.how === 'pictures' });
      if (!r.removed) throw new Error(!r.words ? 'No watermark was found. The pages look like scans or pictures, and a watermark inside a picture can’t be taken out here.' : v.how === 'words' ? `“${v.words}” was not found as a watermark. Check the spelling, or choose “Find the watermark for me”.` : 'No watermark was found. If it is text, choose “Only the words I type”. If it is a logo, choose “Also pictures on every page”.');
      note(`Removed from ${r.pages} of ${doc.getPageCount()} page${doc.getPageCount() === 1 ? '' : 's'}. Look through the new file to check it.`);
      return [{ name: `${baseName(f.name)}-clean.pdf`, blob: await pdfBlob(doc) }];
    },
  }, params);
  root.append(notes('Works for watermarks that were added on top of or behind a PDF page, such as DRAFT or CONFIDENTIAL.', 'It can’t remove a watermark that is part of a scan or a photo.', 'Large slanted text is treated as a watermark. If something else disappears, choose “Only the words I type”.', 'Use it only for files that are yours or that you are allowed to change.'));
  return off;
}

/* ---------- Word, Markdown, HTML ---------- */
export function script(src, name) { // for libraries that are not modules
  return window[name] ? Promise.resolve(window[name]) : new Promise((ok, no) => { const s = h('script', { src: new URL(src, import.meta.url).href, onload: () => ok(window[name]), onerror: () => no(new Error('Part of this converter could not be loaded. Check your internet connection and try again.')) }); document.head.append(s); });
}
const PRINT_NOTE = 'For PDF, your browser’s print window opens. Choose “Save as PDF” as the printer.';
export function word(root, tool, params) {
  const off = fileTool(root, {
    accept: '.docx', exts: ['docx'], what: 'A Word file ending in .docx.',
    options: [{ id: 'to', label: 'Change to', type: 'select', value: 'pdf', alias: { markdown: 'md', text: 'txt' }, options: [['pdf', 'PDF'], ['html', 'HTML web page'], ['md', 'Markdown'], ['txt', 'Plain text']] }],
    async run([f], v, { note }) {
      const m = await script('../../vendor/mammoth/mammoth.browser.min.js', 'mammoth'), L = await import('../lib/html.js');
      let html; try { html = (await m.convertToHtml({ arrayBuffer: await f.arrayBuffer() })).value; } catch { throw new Error('This Word file could not be opened. It may be damaged, locked, or an old .doc file. In Word, save it as .docx and try again.'); }
      html = await L.clean(html); const base = baseName(f.name);
      if (v.to === 'pdf') { await L.printHtml(html, base); note('The print window was opened. Choose “Save as PDF” there. If nothing opened, choose HTML here and print that page.'); return []; }
      if (v.to === 'html') return [{ name: `${base}.html`, blob: textBlob(L.page(html, base), 'text/html') }];
      const text = v.to === 'md' ? await L.htmlToMarkdown(html.replace(/<img[^>]*>/g, '')) : L.htmlToText(html);
      return [{ name: `${base}.${v.to}`, blob: textBlob(text), text }];
    },
  }, params);
  root.append(notes(PRINT_NOTE, 'Text, headings, lists, tables and pictures are kept. Page layout, fonts, headers and footers are not, so for an exact copy use “Save as PDF” inside Word.', 'Old .doc files don’t work. Save them as .docx first.'));
  return off;
}
const SAMPLE = '# Trip notes\n\nWe leave on **Friday** at *nine*.\n\n- Tickets\n- Passports\n\n| Item | Cost |\n| --- | --- |\n| Train | 40 |\n| Hotel | 120 |\n';
export function markdown(root, tool, params) {
  const p = new URLSearchParams([...params].map(([k, v]) => [k, { md: 'markdown', word: 'html', docx: 'html', pdf: 'html', txt: 'text' }[v] || v]));
  const st = status(); let L;
  const asHtml = async () => { L ??= await import('../lib/html.js'); const s = t.input.value; return L.clean(t.from.value === 'markdown' ? await L.markdownToHtml(s) : t.from.value === 'html' ? s : h('div', {}, s.split(/\n{2,}/).map((x) => h('p', {}, x))).innerHTML); };
  const act = (label, f) => h('button', { type: 'button', class: 'btn', onclick: async () => { try { if (!t.input.value.trim()) throw new Error('Write or paste something first.'); st.set(''); await f(await asHtml()); } catch (e) { st.set(message(e), true); } } }, label);
  const t = textTool(root, {
    from: [['markdown', 'Markdown'], ['html', 'HTML'], ['text', 'Plain text']], to: [['html', 'HTML'], ['markdown', 'Markdown'], ['text', 'Plain text']], start: { from: 'markdown', to: 'html', text: p.get('from') === 'html' ? '<h1>Trip notes</h1>\n<p>We leave on <strong>Friday</strong>.</p>' : SAMPLE },
    open: '.md,.markdown,.html,.htm,.txt', detect: (e) => ({ md: 'markdown', markdown: 'markdown', html: 'html', htm: 'html', txt: 'text' }[e]),
    run: async (s, a, b) => { L ??= await import('../lib/html.js'); if (a === b) return s; if (a === 'text') return b === 'html' ? s.split(/\n{2,}/).map((x) => h('p', {}, x).outerHTML).join('\n') : s; const html = a === 'markdown' ? await L.markdownToHtml(s) : s; return b === 'html' ? html : b === 'text' ? L.htmlToText(html) : L.htmlToMarkdown(html); },
    file: (to) => [`document.${{ html: 'html', markdown: 'md', text: 'txt' }[to]}`, to === 'html' ? 'text/html' : 'text/plain'],
  }, p);
  root.append(h('div', { class: 'row' }, act('Save as Word', async (html) => save((await import('../lib/docx.js')).htmlToDocx(L.toBody(html)), 'document.docx')), act('Save as PDF', (html) => { toast('Choose “Save as PDF” in the print window'); return L.printHtml(html, 'document'); })), st.el, notes(PRINT_NOTE, 'Word files keep headings, lists, tables and links. Pictures are left out.'));
}

/* ---------- Excel and ZIP ---------- */
export const cell = (v) => { // Excel cells can hold formulas, links and styled text; keep what a reader sees
  if (v === null || v === undefined) return '';
  if (v instanceof Date) { const s = v.toISOString(); return s.endsWith('T00:00:00.000Z') ? s.slice(0, 10) : s.replace('T', ' ').replace(/\.\d+Z$/, ''); }
  if (typeof v !== 'object') return v;
  if (v.richText) return v.richText.map((r) => r.text).join('');
  if ('result' in v || 'formula' in v || 'sharedFormula' in v) return cell(v.result);
  if ('error' in v) return v.error;
  return 'text' in v ? cell(v.text) : '';
};
export function excel(root, tool, params) {
  const want = { excel: 'xlsx' }[params.get('to')] || params.get('to') || 'csv';
  const off = fileTool(root, {
    accept: '.xlsx,.csv,.tsv,.json', exts: ['xlsx', 'csv', 'tsv', 'json'], what: 'XLSX, CSV, TSV or JSON.',
    options: [{ id: 'fmt', label: 'Change to', type: 'select', value: want, options: [['csv', 'CSV'], ['json', 'JSON'], ['xlsx', 'Excel (XLSX)']] }],
    async run([f], v) {
      const X = await script('../../vendor/exceljs/exceljs.min.js', 'ExcelJS'), base = baseName(f.name), kind = ext(f.name); let sheets;
      if (kind === 'xlsx') {
        const wb = new X.Workbook(); try { await wb.xlsx.load(await f.arrayBuffer()); } catch { throw new Error('This Excel file could not be opened. It may be damaged, locked with a password, or an old .xls file.'); }
        sheets = wb.worksheets.map((ws) => { const rows = []; for (let r = 1; r <= ws.rowCount; r++) { const row = []; for (let c = 1; c <= ws.columnCount; c++) row.push(cell(ws.getRow(r).getCell(c).value)); rows.push(row); } return [ws.name, rows]; }).filter(([, r]) => r.length);
        if (!sheets.length) throw new Error('This Excel file is empty.');
      } else {
        const t = await f.text(); let rows;
        if (kind === 'json') { try { rows = dataToRows(JSON.parse(t.replace(/^\uFEFF/, ''))); } catch (e) { throw new Error(`This is not valid JSON. ${e.message}`); } } else rows = parseCSV(t, kind === 'tsv' ? '\t' : undefined);
        sheets = [[base, rows]];
      }
      if (v.fmt === 'xlsx') {
        const wb = new X.Workbook();
        for (const [n, rows] of sheets) {
          const ws = wb.addWorksheet(n.replace(/[\\/*?:[\]]/g, ' ').replace(/^'|'$/g, '').slice(0, 31).trim() || 'Sheet1'), typed = rowsToObjects(rows);
          if (rows.length) { ws.addRow(rows[0].map((x) => cell(x))); ws.getRow(1).font = { bold: true }; for (const o of typed) ws.addRow(Object.values(o).map((x) => (x !== null && typeof x === 'object' ? JSON.stringify(x) : x === '' ? null : x))); }
          ws.columns?.forEach((c, i) => { c.width = Math.min(50, Math.max(9, ...rows.slice(0, 200).map((r) => String(r[i] ?? '').length + 2))); });
        }
        return [{ name: `${base}.xlsx`, blob: new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) }];
      }
      const one = sheets.length === 1;
      return sheets.map(([n, rows]) => { const text = v.fmt === 'csv' ? toCSV(rows) : JSON.stringify(rowsToObjects(rows, kind !== 'xlsx'), null, 2); return { name: `${one ? base : `${base}-${n}`}.${v.fmt}`, blob: textBlob((v.fmt === 'csv' ? '\uFEFF' : '') + text, v.fmt === 'csv' ? 'text/csv' : 'application/json'), text }; });
    },
  }, params);
  root.append(notes('A file with several sheets gives one CSV or JSON for each sheet.', 'Formulas become their last saved results. Colours, charts and column widths are not kept.', 'Old .xls files don’t work. Save them as .xlsx first.'));
  return off;
}

export function zip(root, tool, params) {
  let off = null; const place = h('div');
  const mode = select([['make', 'Make a ZIP'], ['open', 'Open a ZIP']], params.get('from') === 'zip' ? 'open' : 'make', () => draw());
  function draw() {
    off?.(); place.replaceChildren();
    off = mode.value === 'make' ? fileTool(place, {
      multiple: true, action: 'Make ZIP', compare: true, what: 'Any kind of file.',
      async run(files, v, { signal }) {
        const z = await import('../../vendor/fflate/browser.js'), o = {};
        for (const f of files) { stopIf(signal); let n = f.name, i = 2; while (o[n]) n = f.name.replace(/(\.[^.]+)?$/, (e) => ` (${i++})${e}`); o[n] = [new Uint8Array(await f.arrayBuffer()), { level: /\.(jpe?g|png|webp|gif|heic|mp[34]|mov|webm|zip|docx|xlsx|pptx)$/i.test(n) ? 0 : 6 }]; }
        const d = await new Promise((ok, no) => z.zip(o, (e, x) => (e ? no(e) : ok(x))));
        return [{ name: files.length === 1 ? `${baseName(files[0].name)}.zip` : 'files.zip', blob: new Blob([d], { type: 'application/zip' }) }];
      },
    }, params) : fileTool(place, {
      accept: '.zip', exts: ['zip'], action: 'Open ZIP', what: 'You can then download the files inside.',
      async run([f]) {
        const z = await import('../../vendor/fflate/browser.js'), buf = new Uint8Array(await f.arrayBuffer()); let total = 0, n = 0;
        const files = await new Promise((ok, no) => z.unzip(buf, { filter: (x) => { if (x.name.endsWith('/')) return false; total += x.originalSize; n++; if (total > 1.5e9 || n > 2000) throw new Error('This ZIP holds too much to open in a browser.'); return true; } }, (e, d) => (e ? no(e) : ok(d)))).catch((e) => { throw /holds too much/.test(e.message) ? e : new Error('This ZIP could not be opened. It may be damaged or locked with a password.'); });
        const out = Object.entries(files).map(([name, d]) => ({ name, blob: new Blob([d]) }));
        if (!out.length) throw new Error('This ZIP is empty.'); return out;
      },
    }, params);
  }
  root.append(h('div', { class: 'row lead' }, field('What to do', mode)), place); draw();
  return () => off?.();
}
