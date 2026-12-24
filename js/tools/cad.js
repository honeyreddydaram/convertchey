import { fileTool, notes, baseName, ext } from '../ui.js';
import { encode, openImage, toCanvas, dims } from '../lib/imagefile.js';
import { openPdf, pageList } from './files.js';
import { parseNumber } from '../lib/numbers.js';

const TYPES = { svg: 'image/svg+xml', pdf: 'application/pdf', dwg: 'application/acad', dxf: 'application/dxf' };
export function work(job, signal, tell) {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('../lib/cad-worker.js', import.meta.url), { type: 'module' });
    const end = (f, x) => { w.terminate(); f(x); };
    signal.addEventListener('abort', () => end(no, new DOMException('', 'AbortError')));
    w.onmessage = ({ data }) => (data.at ? tell?.(data.at, data.text) : data.error ? end(no, new Error(data.error)) : end(ok, data));
    w.onerror = () => end(no, new Error('Part of this converter could not be loaded. Check your internet connection, or update your browser, and try again.'));
    w.postMessage(job, job.buffer ? [job.buffer] : job.sketch ? [job.sketch.gray.buffer] : job.old ? [job.old.buffer, job.new.buffer] : []);
  });
}
const RELEASE = { id: 'release', label: 'AutoCAD version', type: 'select', value: '2010', options: [['2018', '2018 or newer'], ['2013', '2013'], ['2010', '2010 (suits most)'], ['2004', '2004'], ['2000', '2000 (oldest)']], show: (v) => /dwg|dxf/.test(v.to) };
const view = (v) => /svg|pdf|png/.test(v.to);

export function cad(root, tool, params) {
  const off = fileTool(root, {
    accept: '.dwg,.dxf', exts: ['dwg', 'dxf'], multiple: true, what: 'DWG or DXF drawings.',
    options: [
      { id: 'to', label: 'Change to', type: 'select', value: params.get('from') === 'dxf' ? 'dwg' : 'pdf', options: [['pdf', 'PDF'], ['svg', 'SVG'], ['dxf', 'DXF'], ['dwg', 'DWG'], ['png', 'PNG picture']] },
      { id: 'paper', label: 'Paper size', type: 'select', value: 'a3', options: [['a4', 'A4'], ['a3', 'A3'], ['a2', 'A2'], ['a1', 'A1'], ['a0', 'A0'], ['letter', 'US Letter'], ['tabloid', 'US Tabloid (11 × 17 in)']], show: (v) => v.to === 'pdf' },
      { id: 'colour', label: 'Colours', type: 'select', value: 'own', options: [['own', 'As in the drawing'], ['black', 'All black']], show: view },
      { id: 'size', label: 'Size', type: 'select', value: 'fit', options: [['fit', 'Fit the screen'], ['real', 'Real size (for cutting machines)']], show: (v) => v.to === 'svg' }, RELEASE],
    async run(files, v, { progress, signal, note }) {
      const out = [];
      for (const [i, f] of files.entries()) {
        progress(i / files.length, files.length > 1 ? `Drawing ${i + 1} of ${files.length}…` : 'Converting the drawing…');
        const r = await work({ buffer: await f.arrayBuffer(), kind: ext(f.name), to: v.to === 'png' ? 'svg' : v.to, paper: v.paper, black: v.colour === 'black', real: v.to === 'svg' && v.size === 'real', release: v.release }, signal);
        r.notes.forEach(note); const name = `${baseName(f.name)}.${v.to}`;
        if (v.to !== 'png') { out.push({ name: v.to === ext(f.name) ? `${baseName(f.name)}-${v.release}.${v.to}` : name, blob: new Blob([r.out], { type: TYPES[v.to] }) }); continue; }
        const img = await openImage(new File([r.out], 'x.svg', { type: TYPES.svg })), k = 3000 / Math.max(img.width, img.height);
        // drawn again from the SVG at full size, so lines stay sharp
        const svg = new TextDecoder().decode(r.out).replace(/ width="(\d+)" height="(\d+)"/, (_, a, b) => ` width="${Math.round(a * k)}" height="${Math.round(b * k)}"`);
        out.push({ name, blob: await encode(toCanvas(await openImage(new File([svg], 'x.svg', { type: TYPES.svg }))), 'png') });
      }
      return out;
    },
  }, params);
  root.append(notes('PDF, SVG and PNG show the main drawing (model space) from above. Layout pages, 3D solids and attached pictures are not included.', 'Layers that are switched off or frozen are left out of PDF, SVG and PNG.', 'Text uses a standard font, so it can look a little different from AutoCAD.', 'Before you use a converted DWG or DXF for real work, open it and check it against the original.'));
  return off;
}

/* ---------- PDF to DWG or DXF ---------- */
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const on = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const rgb = (s) => (typeof s === 'string' && /^#[0-9a-f]{6}/i.test(s) ? [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) : null);
const near = (a, b, t = 1e-3) => Math.abs(a[0] - b[0]) < t && Math.abs(a[1] - b[1]) < t;

// One Bézier curve: a single arc when it is round, otherwise short straight pieces. Returns [[x, y, bulge], ...] without the end point.
function curve(a, b, c, d) {
  const at = (t) => { const u = 1 - t; return [0, 1].map((i) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]); };
  const m = at(0.5), dx = d[0] - a[0], dy = d[1] - a[1], chord = Math.hypot(dx, dy);
  if (chord > 1e-6) {
    const sag = ((m[0] - a[0]) * dy - (m[1] - a[1]) * dx) / chord, k = 2 * sag / chord; // how far the middle bows out
    if (Math.abs(sag) < 0.01) return [[...a, 0]];
    const h = (1 - k * k) / (4 * k), cx = (a[0] + d[0]) / 2 - dy * h, cy = (a[1] + d[1]) / 2 + dx * h, r = Math.hypot(a[0] - cx, a[1] - cy);
    if ([0.2, 0.35, 0.5, 0.65, 0.8].every((t) => { const p = at(t); return Math.abs(Math.hypot(p[0] - cx, p[1] - cy) - r) < Math.max(0.004 * r, 0.01); })) return [[...a, k]];
  }
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]) + Math.hypot(d[0] - c[0], d[1] - c[1]), n = Math.min(48, Math.max(3, Math.ceil(Math.sqrt(long) * 1.5)));
  return Array.from({ length: n }, (_, i) => [...at(i / n), 0]);
}

async function shapesOf(page, P, fills) {
  const { OPS } = P, vp = page.getViewport({ scale: 1 }), H = vp.height, base = mul([1, 0, 0, -1, 0, H], vp.transform);
  const ops = await page.getOperatorList(), out = []; let images = 0, dark = false;
  let g = { m: base, s: [0, 0, 0], f: [0, 0, 0], w: 1, clip: [-1, -1, vp.width + 1, H + 1] }, pending = false; const stack = [];
  const outside = (l, c) => l.every((p) => p[0] < c[0]) || l.every((p) => p[0] > c[2]) || l.every((p) => p[1] < c[1]) || l.every((p) => p[1] > c[3]);
  for (let i = 0; i < ops.fnArray.length; i++) {
    const f = ops.fnArray[i], a = ops.argsArray[i];
    if (f === OPS.save) stack.push({ ...g }); else if (f === OPS.restore) g = stack.pop() || g; else if (f === OPS.transform) g.m = mul(g.m, a);
    else if (f === OPS.paintFormXObjectBegin) { stack.push({ ...g }); if (a[0]) g.m = mul(g.m, a[0]); } else if (f === OPS.paintFormXObjectEnd) g = stack.pop() || g;
    else if (f === OPS.setLineWidth) g.w = a[0]; else if (f === OPS.setStrokeRGBColor) g.s = rgb(a[0]); else if (f === OPS.setFillRGBColor) g.f = rgb(a[0]);
    else if (f === OPS.setStrokeColorN) g.s = [0, 0, 0]; else if (f === OPS.setFillColorN || f === OPS.setFillTransparent) g.f = null; else if (f === OPS.setStrokeTransparent) g.s = null;
    else if (f === OPS.clip || f === OPS.eoClip) pending = true; else if (/^paint.*Image/.test(Object.keys(OPS).find((k) => OPS[k] === f) || '')) images++;
    else if (f === OPS.constructPath) {
      const d = a[1]?.[0], subs = []; let cur = null, p = null;
      if (d && ArrayBuffer.isView(d)) for (let k = 0; k < d.length;) {
        const o = d[k++];
        if (o === 0) { p = on(g.m, d[k], d[k + 1]); k += 2; cur = { v: [], closed: false }; subs.push(cur); cur.end = p; } else if (o === 1) { const q = on(g.m, d[k], d[k + 1]); k += 2; if (cur && !near(p, q)) { cur.v.push([...p, 0]); p = q; cur.end = q; } } else if (o === 2) {
          const b = on(g.m, d[k], d[k + 1]), c = on(g.m, d[k + 2], d[k + 3]), q = on(g.m, d[k + 4], d[k + 5]); k += 6; if (cur) { cur.v.push(...curve(p, b, c, q)); p = q; cur.end = q; }
        } else if (o === 3) { const b = on(g.m, d[k], d[k + 1]), q = on(g.m, d[k + 2], d[k + 3]); k += 4; if (cur) { cur.v.push(...curve(p, [0, 1].map((j) => p[j] + (b[j] - p[j]) * 2 / 3), [0, 1].map((j) => q[j] + (b[j] - q[j]) * 2 / 3), q)); p = q; cur.end = q; } } else if (o === 4 && cur) { const s = cur.v[0]; if (s) { if (!near(cur.end, s)) cur.v.push([...cur.end, 0]); cur.closed = true; p = [s[0], s[1]]; cur = { v: [], closed: false, end: p }; subs.push(cur); } }
      }
      const good = subs.filter((s) => s.v.length); for (const s of good) if (!s.closed) { if (s.v.length > 2 && near(s.end, s.v[0])) s.closed = true; else s.v.push([...s.end, 0]); }
      if (pending && good.length) { const all = good.flatMap((s) => s.v); g.clip = [Math.max(g.clip[0], Math.min(...all.map((q) => q[0]))), Math.max(g.clip[1], Math.min(...all.map((q) => q[1]))), Math.min(g.clip[2], Math.max(...all.map((q) => q[0]))), Math.min(g.clip[3], Math.max(...all.map((q) => q[1])))]; }
      pending = false;
      const op = a[0], stroke = [OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].includes(op), fill = [OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].includes(op);
      const seen = good.filter((s) => !outside(s.v, g.clip)), white = (c) => c.every((x) => x > 250);
      const whole = (v) => [0, 1].every((j) => Math.min(...v.map((q) => q[j])) < 1 && Math.max(...v.map((q) => q[j])) > (j ? H : vp.width) - 1);
      if (fill && g.f && !white(g.f) && seen.length === 1 && whole(seen[0].v)) { dark = true; continue; } // coloured paper is not part of the drawing
      if (fill && fills && g.f && (dark || !white(g.f))) { const loops = seen.map((s) => s.v).filter((v) => v.length > 2 || (v.length === 2 && v.some((q) => q[2]))); if (loops.length) out.push({ fill: true, loops, rgb: g.f }); }
      if (stroke && g.s && (dark || !white(g.s))) for (const s of seen) out.push({ verts: s.v, closed: s.closed || op === OPS.closeStroke, rgb: g.s, w: g.w * Math.sqrt(Math.abs(g.m[0] * g.m[3] - g.m[1] * g.m[2])) * 25.4 / 72 });
    }
  }
  const lines = out.length;
  for (const t of (await page.getTextContent()).items) {
    if (!t.str?.trim()) continue; const m = mul(base, t.transform), h = Math.hypot(m[2], m[3]) * 0.716;
    if (h > 0) out.push({ text: t.str.trimEnd(), x: m[4], y: m[5], h, angle: Math.atan2(m[1], m[0]), rgb: [0, 0, 0] });
  }
  return { out, lines, images, width: vp.width };
}

export function pdfToCad(root, tool, params) {
  const off = fileTool(root, {
    accept: '.pdf,application/pdf', exts: ['pdf'], mime: /pdf$/, what: 'Best with a PDF that was saved from a drawing program.',
    options: [{ id: 'to', label: 'Change to', type: 'select', value: 'dwg', options: [['dwg', 'DWG'], ['dxf', 'DXF']] }, { id: 'pages', label: 'Pages', value: '1', placeholder: 'All', hint: 'For example 1-3, 5' },
      { id: 'unit', label: 'Drawing unit', type: 'select', value: '4', options: [['4', 'Millimetres'], ['5', 'Centimetres'], ['6', 'Metres'], ['1', 'Inches'], ['2', 'Feet']] }, { id: 'scale', label: 'Drawing scale, 1 to', mode: 'decimal', value: '1', hint: 'For a 1:100 plan, enter 100' },
      { id: 'fills', label: 'Filled areas', type: 'select', value: 'yes', options: [['yes', 'Keep'], ['no', 'Leave out']] }, RELEASE],
    async run([f], v, { progress, signal, note }) {
      const scale = parseNumber(v.scale || '1'); if (!(scale > 0)) throw new Error('Enter the scale as a number, such as 100 for a 1:100 plan.');
      const doc = await openPdf(f, signal), P = await import('../../vendor/pdfjs/pdf.min.mjs'), shapes = []; let x = 0, lines = 0, images = 0;
      const k = 25.4 / 72 * scale / { 4: 1, 5: 10, 6: 1000, 1: 25.4, 2: 304.8 }[v.unit];
      try {
        const pages = pageList(v.pages, doc.numPages);
        for (const [i, n] of pages.entries()) {
          if (signal.aborted) return []; progress(i / pages.length * 0.7, `Page ${i + 1} of ${pages.length}…`);
          const r = await shapesOf(await doc.getPage(n + 1), P, v.fills === 'yes'); lines += r.lines; images += r.images;
          const put = (l) => l.map((p) => [(p[0] + x) * k, p[1] * k, p[2]]);
          for (const s of r.out) shapes.push(s.text ? { ...s, x: (s.x + x) * k, y: s.y * k, h: s.h * k } : s.fill ? { ...s, loops: s.loops.map(put) } : { ...s, verts: put(s.verts) });
          x += r.width * 1.05; // pages are placed side by side
        }
      } finally { doc.loadingTask.destroy(); }
      if (!lines) throw new Error(images ? 'This PDF holds a picture or a scan, not real lines, so there is nothing to turn into a drawing. For a scan of a drawing, use “Hand sketch to DWG or DXF” on this site.' : 'There are no lines or shapes on these pages.');
      if (images) note('Pictures in the PDF were left out.');
      progress(0.8, 'Writing the drawing…');
      const r = await work({ shapes, unit: +v.unit, to: v.to, release: v.release }, signal); r.notes.forEach(note);
      return [{ name: `${baseName(f.name)}.${v.to}`, blob: new Blob([r.out], { type: TYPES[v.to] }) }];
    },
  }, params);
  root.append(notes('You get lines, arcs, circles, filled areas and text that you can edit, on layers named Lines, Fills and Text. Text loses its colour.', 'A PDF does not store the original layers, blocks or dimensions, so those can’t be brought back.', 'For scans and photos of drawings, use “Hand sketch to DWG or DXF”.', 'Measure something you know the size of before you use the drawing. If it is wrong, change the scale.'));
  return off;
}

/* ---------- Hand sketch to DWG or DXF ---------- */
export function sketch(root, tool, params) {
  const art = (v) => v.kind !== 'engineer';
  const off = fileTool(root, {
    accept: 'image/*,.heic,.heif,.pdf', exts: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'avif', 'gif', 'bmp', 'svg', 'pdf'], mime: /^image\/|pdf$/, what: 'A photo or scan of your sketch.', action: 'Make the drawing',
    options: [
      { id: 'kind', label: 'What did you draw?', type: 'select', value: 'engineer', options: [['engineer', 'Engineering drawing'], ['art', 'Art: flowing lines'], ['solid', 'Art: solid black shapes']] },
      { id: 'to', label: 'Change to', type: 'select', value: 'dwg', options: [['dwg', 'DWG'], ['dxf', 'DXF'], ['svg', 'SVG']] },
      { id: 'pen', label: 'Lines in the picture', type: 'select', value: 'normal', options: [['normal', 'Normal pen or pencil'], ['faint', 'Faint pencil'], ['dark', 'Only the darkest lines']] },
      { id: 'calm', label: 'Smoothing', type: 'select', value: 'more', options: [['keep', 'Little, keep it hand-drawn'], ['more', 'Medium'], ['most', 'Strong']], show: art },
      { id: 'width', label: 'Longest side of the drawing', mode: 'decimal', value: '200', hint: 'Its real size, so the drawing has the right scale' },
      { id: 'unit', label: 'Unit', type: 'select', value: '4', options: [['4', 'Millimetres'], ['5', 'Centimetres'], ['6', 'Metres'], ['1', 'Inches'], ['2', 'Feet']] }, RELEASE],
    async run([f], v, { progress, signal, note }) {
      const width = parseNumber(v.width || '200'); if (!(width > 0)) throw new Error('Enter the longest side as a number, such as 200.');
      progress(0.03, 'Opening the picture…'); let img;
      if (ext(f.name) === 'pdf' || /pdf$/.test(f.type)) {
        const doc = await openPdf(f, signal); try { const p = await doc.getPage(1), one = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: 2000 / Math.max(one.width, one.height) }); img = Object.assign(document.createElement('canvas'), { width: Math.ceil(vp.width), height: Math.ceil(vp.height) }); await p.render({ canvas: img, viewport: vp, background: '#fff' }).promise; if (doc.numPages > 1) note('Only the first page was used.'); } finally { doc.loadingTask.destroy(); }
      } else img = await openImage(f);
      const [w0, h0] = dims(img), k = Math.min(3, 2000 / Math.max(w0, h0)); /* small pictures are enlarged first: it gives finer curves */ if (Math.max(w0, h0) < 300) note('This picture is very small. A larger one gives a better drawing.');
      const c = toCanvas(img, { width: w0 * k, height: h0 * k, fill: '#fff' }), { width: w, height: h } = c, px = c.getContext('2d').getImageData(0, 0, w, h).data, gray = new Uint8Array(w * h);
      for (let i = 0; i < gray.length; i++) gray[i] = px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11;
      if (signal.aborted) return []; const r = await work({ sketch: { gray, w, h, mode: v.kind, pen: v.pen, calm: v.calm }, width, unit: +v.unit, to: v.to, release: v.release }, signal, progress); r.notes.forEach(note);
      return [{ name: `${baseName(f.name)}.${v.to}`, blob: new Blob([r.out], { type: TYPES[v.to] }), pictures: [['Your sketch', await encode(c, 'jpg', 0.85)], ['The new drawing', new Blob([r.preview], { type: TYPES.svg })]] }];
    },
  }, params);
  root.append(notes('Best results: a dark pen on plain white paper, good light, and the phone held straight above the paper.', 'Engineering straightens the paper, makes nearly level and upright lines exact, joins corners and turns round shapes into true circles and arcs.', 'Thick dark walls in a floor plan become solid, straight walls on their own layers, Walls and Wall fill.', 'Art keeps your curves as smooth splines. For optical illusions with filled black areas, choose “Art: solid black shapes”.', 'Handwriting and numbers become lines, not text, on a layer named Small marks. You can switch that layer off.', 'Measure the drawing before you use it for real work. A hand sketch is never exact.'));
  return off;
}
