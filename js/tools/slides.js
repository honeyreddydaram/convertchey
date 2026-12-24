import { fileTool, notes, baseName } from '../ui.js';
import { encode } from '../lib/imagefile.js';
import { openSlides, textLayer, writePptx } from '../lib/slides.js';
import { openPdf, pageList } from './files.js';

const TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const stopIf = (s) => { if (s.aborted) throw new DOMException('', 'AbortError'); };

export function pptToPdf(root, tool, params) {
  const off = fileTool(root, {
    accept: '.pptx,.ppsx,.potx,.pptm,.ppt', exts: ['pptx', 'ppsx', 'potx', 'pptm', 'ppt'], multiple: true, what: 'PowerPoint files (.pptx).',
    options: [
      { id: 'to', label: 'Change to', type: 'select', value: 'pdf', alias: { jpeg: 'jpg' }, options: [['pdf', 'PDF'], ['png', 'PNG pictures'], ['jpg', 'JPG pictures']] },
      { id: 'detail', label: 'Detail', type: 'select', value: '2400', options: [['1600', 'Small file'], ['2400', 'Sharp'], ['3600', 'Best for print']] },
      { id: 'hidden', label: 'Hidden slides', type: 'select', value: 'no', options: [['no', 'Leave out'], ['yes', 'Include']] },
    ],
    async run(files, v, { progress, signal, note }) {
      const out = [];
      for (const [i, f] of files.entries()) {
        const deck = await openSlides(f); let bad = 0;
        try {
          const all = deck.slides, slides = v.hidden === 'yes' ? all : all.filter((s) => !s.hidden), k = 0.75; // 96 px and 72 pt are one inch
          if (!slides.length) throw new Error('All slides in this presentation are hidden. Set “Hidden slides” to “Include”.');
          if (slides.length < all.length) note(`Hidden slides left out: ${all.length - slides.length}.`);
          const lib = v.to === 'pdf' && await import('../../vendor/pdf-lib/pdf-lib.esm.min.js'), doc = lib && await lib.PDFDocument.create(), text = doc && textLayer(doc, lib), W = deck.width * k, H = deck.height * k;
          for (const [j, s] of slides.entries()) {
            stopIf(signal); progress((i + j / slides.length) / files.length, `Slide ${j + 1} of ${slides.length}…`);
            const r = await deck.draw(s, Math.min(+v.detail, +v.detail * deck.width / deck.height)); bad += r.bad;
            if (doc) {
              const page = doc.addPage([W, H]); page.drawImage(await doc.embedJpg(await (await encode(r.canvas, 'jpg', 0.93)).arrayBuffer()), { x: 0, y: 0, width: W, height: H });
              text.add(page, r.words, k, H); for (const l of r.links) try { text.link(page, l, k, H); } catch { /* a web address that is not valid */ }
            } else out.push({ name: `${baseName(f.name)}-slide-${String(j + 1).padStart(String(slides.length).length, '0')}.${v.to}`, blob: await encode(r.canvas, v.to, 0.93) });
            r.canvas.width = r.canvas.height = 0;
          }
          if (doc) { text.finish(); out.push({ name: `${baseName(f.name)}.pdf`, blob: new Blob([await doc.save()], { type: 'application/pdf' }) }); }
        } finally { deck.close(); }
        if (bad) note(`${bad} item${bad === 1 ? '' : 's'} could not be drawn. Check the result against the original.`);
      }
      return out;
    },
  }, params);
  root.append(notes('Each slide becomes one page. You can search and copy the text in the PDF.', 'Fonts that are not on this device are replaced, so line breaks can move a little.', 'Animations, sound and video are not kept, and speaker notes are left out.', 'Old .ppt files need to be saved as .pptx in PowerPoint first.'));
  return off;
}

/* ---------- PDF to PowerPoint ---------- */
const SIGN = { '\uf0b7': '•', '\uf0a7': '▪', '\uf0d8': '➢', '\uf0fc': '✓', '\uf0a8': '◻', '\uf0e0': '→' }; // Symbol and Wingdings letters
const BULLET = /^\s*[•◦▪▫■□●○‣⁃➢✓✔◻–—*o-]\s*$/;
const hex = (c) => c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
const FAMILY = [[/^(arial|helvetica|liberationsans|nimbussans)/i, 'Arial'], [/^(timesnewroman|times|liberationserif|nimbusrom)/i, 'Times New Roman'], [/^(couriernew|courier|liberationmono)/i, 'Courier New'], [/^(calibri|carlito)/i, 'Calibri'], [/^(cambria|caladea)/i, 'Cambria']];
function fontOf(page, id, generic) {
  let f; try { f = page.commonObjs.get(id); } catch { /* not loaded */ }
  const raw = (f?.name || '').replace(/^[A-Z]{6}\+/, ''), base = raw.replace(/[-,_ ]?(bold|semibold|demi|black|heavy|light|medium|regular|roman|italic|oblique|book|it|bd|mt|ps)+$/i, '').replace(/[-,](.*)$/, '');
  const known = FAMILY.find(([re]) => re.test(raw.replace(/\s/g, '')))?.[1] || (/^[A-Z][A-Za-z ]{2,}$/.test(base) ? base.replace(/([a-z])([A-Z])/g, '$1 $2') : generic === 'serif' ? 'Times New Roman' : generic === 'monospace' ? 'Courier New' : 'Arial');
  return { font: known, bold: !!(f?.bold || f?.black || /bold|black|heavy|demi/i.test(raw)), italic: !!(f?.italic || /italic|oblique/i.test(raw)) };
}

async function pageToSlide(page, lib, wantText) {
  const { OPS } = lib, one = page.getViewport({ scale: 1 }), scale = Math.min(3, 2400 / Math.max(one.width, one.height)), vp = page.getViewport({ scale });
  const W = Math.ceil(vp.width), H = Math.ceil(vp.height), shows = new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText]);
  const paint = async (filter) => { const c = document.createElement('canvas'); c.width = W; c.height = H; await page.render({ canvas: c, viewport: vp, background: '#fff', operationsFilter: filter }).promise; return c; };
  let items = [], seen = 0, ghost = 0, scanned = false, mode = 0; const full = await paint((i, list) => { const f = list.fnArray[i]; if (f === OPS.setTextRenderingMode) mode = list.argsArray[i][0]; else if (shows.has(f)) { seen++; if (mode === 3 || mode === 7) ghost++; } return true; });
  let back = full;
  if (wantText) {
    const t = await page.getTextContent(); items = t.items.filter((x) => x.str?.trim());
    if (ghost > seen / 2) { scanned = true; items = []; } // invisible text over a scan: the picture already shows it
    if (items.length) { back = await paint((i, list) => !shows.has(list.fnArray[i])); items = place(items, t.styles, page, vp, scale, full, back, lib); }
  }
  // a page without artwork needs no picture
  const small = document.createElement('canvas'); small.width = small.height = 1; const px = back.getContext('2d').getImageData(0, 0, W, H).data, d32 = new Uint32Array(px.buffer); let plain = true; for (let i = 1; i < d32.length; i++) if (d32[i] !== d32[0]) { plain = false; break; }
  let image = null;
  if (!plain) { let b = await encode(back, 'png'), type = 'png'; if (b.size > 600000) { const j = await encode(back, 'jpg', 0.92); if (j.size < b.size * 0.7) { b = j; type = 'jpg'; } } image = { bytes: new Uint8Array(await b.arrayBuffer()), type }; }
  const r = { image, fill: plain ? hex([px[0], px[1], px[2]]) : null, boxes: group(items), width: one.width, height: one.height, scanned, art: !plain };
  full.width = back.width = 0; page.cleanup(); return r;
}

function place(items, styles, page, vp, scale, full, back, lib) {
  const a = full.getContext('2d').getImageData(0, 0, full.width, full.height).data, b = back.getContext('2d').getImageData(0, 0, full.width, full.height).data, W = full.width, H = full.height, cache = {};
  return items.map((t) => {
    const m = lib.Util.transform(vp.transform, t.transform), size = Math.hypot(m[2], m[3]) / scale, angle = Math.atan2(m[1], m[0]), w = t.width, st = styles[t.fontName] || {}, up = [m[2] / (Math.hypot(m[2], m[3]) || 1), m[3] / (Math.hypot(m[2], m[3]) || 1)];
    // The text's colour is the one that stands out most from the page drawn without text.
    const c = Math.cos(angle), s = Math.sin(angle), P = [[0, -0.25], [1, -0.25], [0, 0.9], [1, 0.9]].map(([u, v]) => [m[4] + c * w * scale * u + up[0] * v * size * scale, m[5] + s * w * scale * u + up[1] * v * size * scale]);
    const x0 = Math.max(0, Math.floor(Math.min(...P.map((p) => p[0])))), x1 = Math.min(W - 1, Math.ceil(Math.max(...P.map((p) => p[0])))), y0 = Math.max(0, Math.floor(Math.min(...P.map((p) => p[1])))), y1 = Math.min(H - 1, Math.ceil(Math.max(...P.map((p) => p[1])))), votes = new Map(); let top = 0;
    const diff = (i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]), step = Math.max(1, Math.floor((x1 - x0) / 400));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x += step) top = Math.max(top, diff((y * W + x) * 4));
    if (top) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x += step) { const i = (y * W + x) * 4; if (diff(i) >= top * 0.9) { const k = `${a[i] >> 3},${a[i + 1] >> 3},${a[i + 2] >> 3}`, q = votes.get(k) || [0, 0, 0, 0]; q[0] += a[i]; q[1] += a[i + 1]; q[2] += a[i + 2]; q[3]++; votes.set(k, q); } }
    const best = [...votes.values()].sort((p, q) => q[3] - p[3])[0], rgb = best ? best.slice(0, 3).map((x) => x / best[3]) : [0, 0, 0];
    const look = cache[t.fontName] ||= fontOf(page, t.fontName, st.fontFamily);
    return { text: t.str.replace(/[\uf0a0-\uf0ff]/g, (q) => SIGN[q] || q), x: m[4] / scale, y: m[5] / scale, w, size, angle: Math.abs(angle) < 0.002 ? 0 : angle, asc: st.ascent > 0.5 && st.ascent < 1.3 ? st.ascent : 0.9, rtl: t.dir === 'rtl', colour: top ? hex(rgb.map((x) => (x < 12 ? 0 : x > 245 ? 255 : x))) : null, ...look };
  }).filter((t) => t.size > 0.5 && t.colour);
}

// Joins pieces of text into lines, and lines into boxes. Coordinates run along and across the direction of the text.
function group(items) {
  const lines = [];
  for (const t of items) {
    const c = Math.cos(t.angle), s = Math.sin(t.angle), u = t.x * c + t.y * s, v = -t.x * s + t.y * c, near = lines.findLast((l) => Math.abs(l.angle - t.angle) < 0.01 && Math.abs(l.v - v) < Math.min(l.size, t.size) * 0.35 && u >= l.end - t.size * 0.4 && u - l.end < Math.max(l.size, t.size) * (l.runs.length ? 0.9 : 4));
    const same = (r) => r.font === t.font && r.bold === t.bold && r.italic === t.italic && r.colour === t.colour && Math.abs(r.size - t.size) < 0.3;
    if (!near && BULLET.test(t.text)) { lines.push({ u, v, end: u + t.w, size: t.size, asc: t.asc, angle: t.angle, runs: [], sign: { ch: t.text.trim(), u, t } }); continue; }
    if (near && !near.runs.length) { Object.assign(near, { u, end: u + t.w, size: t.size, asc: t.asc, runs: [{ ...t }] }); continue; }
    if (!near) { lines.push({ u, v, end: u + t.w, size: t.size, asc: t.asc, angle: t.angle, runs: [{ ...t }] }); continue; }
    const last = near.runs.at(-1), gap = u - near.end > t.size * 0.15 && !/\s$/.test(last.text) && !/^\s/.test(t.text) ? ' ' : '';
    if (same(last)) last.text += gap + t.text; else { last.text += gap; near.runs.push({ ...t }); }
    near.end = Math.max(near.end, u + t.w); near.size = Math.max(near.size, t.size);
  }
  for (const l of lines) if (!l.runs.length) { l.runs = [{ ...l.sign.t }]; l.sign = null; } // a lone dash is just text
  const boxes = [];
  for (const l of lines) {
    const b = boxes.findLast((x) => { const p = x.lines.at(-1), d = l.v - p.v; return x.angle === l.angle && (!x.signs || x.can.includes('l')) && (!l.sign || (x.lines[0].sign && Math.abs(x.lines.findLast((q) => q.sign).sign.u - l.sign.u) < 1)) && Math.abs(p.size - l.size) < 0.6 && d > l.size * 0.8 && d < l.size * 1.9 && (!x.step || Math.abs(d - x.step) < l.size * 0.12) && ['l', 'ctr', 'r'].some((k) => x.fits(k, l)); });
    if (b) { b.step ||= l.v - b.lines.at(-1).v; b.can = b.can.filter((k) => b.at(k, l)); b.lines.push(l); continue; }
    const at = (k, m) => { const p = n.lines[0], t = l.size * 0.25; return k === 'l' ? Math.abs(p.u - m.u) < t : k === 'r' ? Math.abs(p.end - m.end) < t : Math.abs(p.u + p.end - m.u - m.end) < 2 * t; };
    const n = { angle: l.angle, lines: [l], step: 0, signs: !!l.sign, can: l.sign ? ['l'] : ['l', 'ctr', 'r'], at, fits: (k, m) => n.can.includes(k) && at(k, m) }; boxes.push(n);
  }
  return boxes.map((b) => {
    const text = Math.min(...b.lines.map((l) => l.u)), u0 = b.signs ? Math.min(...b.lines.filter((l) => l.sign).map((l) => l.sign.u)) : text, u1 = Math.max(...b.lines.map((l) => l.end)), f = b.lines[0], gap = b.step ? b.step / (f.size * 1.2) : 0, top = f.v - f.size * (gap && gap < 1 ? f.asc - 1.2 * (1 - gap) : f.asc + (gap > 1 ? 1.2 * (gap - 1) : 0)), w = u1 - u0, h = b.lines.at(-1).v + f.size * 0.3 - top;
    const c = Math.cos(b.angle), s = Math.sin(b.angle), mu = (u0 + u1) / 2, mv = top + h / 2; // turned about its middle
    return { x: mu * c - mv * s - w / 2, y: mu * s + mv * c - h / 2, w, h, rot: b.angle * 180 / Math.PI, align: b.lines.length > 1 ? b.can[0] || 'l' : 'l', gap, indent: b.signs ? text - u0 : 0,
      paras: b.lines.reduce((all, l) => { if (b.signs && !l.sign) all.at(-1).lines.push(l.runs); else all.push({ sign: l.sign?.ch, colour: l.sign?.t.colour, lines: [l.runs] }); return all; }, []) };
  });
}

export function pdfToPpt(root, tool, params) {
  const off = fileTool(root, {
    accept: '.pdf,application/pdf', exts: ['pdf'], mime: /pdf$/, what: 'Each page becomes a slide.',
    options: [{ id: 'mode', label: 'Text', type: 'select', value: 'edit', options: [['edit', 'Can be edited'], ['exact', 'Part of the picture (exact look)']] }, { id: 'pages', label: 'Pages', placeholder: 'All', hint: 'For example 1-3, 5' }],
    async run([f], v, { progress, signal, note }) {
      const doc = await openPdf(f, signal, { fontExtraProperties: true }), lib = await import('../../vendor/pdfjs/pdf.min.mjs'), slides = []; let scans = 0;
      try {
        const pages = pageList(v.pages, doc.numPages);
        for (const [i, n] of pages.entries()) { stopIf(signal); progress(i / pages.length, `Page ${i + 1} of ${pages.length}…`); const s = await pageToSlide(await doc.getPage(n + 1), lib, v.mode === 'edit'); if (s.scanned || (!s.boxes.length && s.art)) scans++; slides.push(s); }
      } finally { doc.loadingTask.destroy(); }
      // All slides in a file share one size, so the first page decides and a very large or small page is scaled.
      const { width, height } = slides[0], fit = Math.min(1, 4000 / Math.max(width, height)) * Math.max(1, 73 / Math.min(width, height)), W = width * fit, H = height * fit; let mixed = false;
      for (const s of slides) {
        const k = Math.min(W / s.width, H / s.height), dx = (W - s.width * k) / 2, dy = (H - s.height * k) / 2;
        if (dx > 1 || dy > 1) { mixed = true; if (s.image) s.image = await framed(s.image, W, H, s.width * k, s.height * k); }
        for (const b of s.boxes) { b.x = b.x * k + dx; b.y = b.y * k + dy; b.w *= k; b.h *= k; b.indent *= k; for (const q of b.paras) for (const l of q.lines) for (const r of l) r.size *= k; }
      }
      if (mixed) note('The pages have different shapes, so some slides have empty space at the sides.');
      if (scans && v.mode === 'edit') note(`${scans === slides.length ? 'These pages have' : `${scans} page${scans === 1 ? ' has' : 's have'}`} no text that can be edited, only a picture. This is normal for scans.`);
      return [{ name: `${baseName(f.name)}.pptx`, blob: new Blob([writePptx(slides, W, H)], { type: TYPE }) }];
    },
  }, params);
  root.append(notes('Text goes into text boxes you can edit. Pictures, lines and shapes become the slide’s background picture.', 'A PDF does not store slide layouts, charts, tables or animations, so those can’t be brought back.', 'If a font in the PDF is not on your computer, PowerPoint shows another one and text can shift a little.', 'For scans, or when the look matters most, choose “Part of the picture”.'));
  return off;
}
async function framed({ bytes, type }, W, H, w, h) { // a page of another shape, centred on the slide
  const img = await createImageBitmap(new Blob([bytes])), k = img.width / w, c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, (W - w) / 2 * k, (H - h) / 2 * k);
  return { bytes: new Uint8Array(await (await encode(c, type, 0.92)).arrayBuffer()), type };
}
