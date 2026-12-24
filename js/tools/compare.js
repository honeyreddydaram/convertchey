// Compare two files: what was added, removed or changed between the old and the new one.
import { h, field, select, notes, status, message, save, textBlob, size, ext, baseName, newId, toast } from '../ui.js';
import { diffLines, diffTable, words, toLines, alike, pairUp, diff, hunks } from '../lib/diff.js';
import { viewer, drawingScene, comparePictures, COLOURS } from '../lib/viewer.js';
import { encode, openImage, toCanvas, dims } from '../lib/imagefile.js';
import { parseCSV } from '../lib/data.js';
import { openPdf, paragraphs, cell, script } from './files.js';
import { work } from './cad.js';

const KINDS = { cad: ['dwg', 'dxf'], pdf: ['pdf'], slides: ['pptx'], picture: ['png', 'jpg', 'jpeg', 'jfif', 'webp', 'gif', 'bmp', 'heic', 'heif', 'avif', 'ico', 'svg'], table: ['xlsx', 'csv', 'tsv'], word: ['docx'] };
const OLD = { doc: 'docx', ppt: 'pptx', xls: 'xlsx' };
const kindOf = (f) => Object.keys(KINDS).find((k) => KINDS[k].includes(ext(f.name))) || 'text';
const PAGED = ['pdf', 'slides', 'picture'], plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const stopIf = (s) => { if (s.aborted) throw new DOMException('', 'AbortError'); }, breathe = () => new Promise((r) => setTimeout(r));
const letters = (n) => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };

/* ---------- reading ---------- */
async function readText(f) {
  const b = new Uint8Array(await f.arrayBuffer()), wide = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : null;
  if (wide) return new TextDecoder(wide).decode(b);
  if (b.subarray(0, 8000).includes(0)) return null; // not text
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}
async function readWord(f) {
  const m = await script('../../vendor/mammoth/mammoth.browser.min.js', 'mammoth'), L = await import('../lib/html.js');
  try { return L.htmlToText(await L.clean((await m.convertToHtml({ arrayBuffer: await f.arrayBuffer() })).value.replace(/<img[^>]*>/g, ''))); } catch { throw new Error(`${f.name} could not be opened. It may be damaged or locked with a password.`); }
}
async function readTable(f) {
  if (ext(f.name) !== 'xlsx') { try { return [['', parseCSV(await readText(f) ?? '', ext(f.name) === 'tsv' ? '\t' : undefined)]]; } catch (e) { throw new Error(`${f.name}: ${e.message}`); } }
  const X = await script('../../vendor/exceljs/exceljs.min.js', 'ExcelJS'), wb = new X.Workbook();
  try { await wb.xlsx.load(await f.arrayBuffer()); } catch { throw new Error(`${f.name} could not be opened. It may be damaged or locked with a password.`); }
  return wb.worksheets.map((ws) => { const rows = []; for (let r = 1; r <= ws.rowCount; r++) { const row = []; for (let c = 1; c <= ws.columnCount; c++) row.push(cell(ws.getRow(r).getCell(c).value)); rows.push(row); } return [ws.name, rows]; });
}
// PDF pages, slides and pictures all become { count, text(i), picture(i, width), close() }
async function readPages(f, signal) {
  const kind = kindOf(f);
  if (kind === 'picture') { const img = await openImage(f); return { count: 1, text: async () => [], async picture(_, width) { const [w, H] = dims(img), k = Math.min(1, width / Math.max(w, H)); return toCanvas(img, { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(H * k)), fill: '#fff' }); }, size: dims(img), close() {} }; }
  if (kind === 'slides') {
    const { openSlides } = await import('../lib/slides.js'), s = await openSlides(f);
    const drawn = async (i, w) => s.draw(s.slides[i], w);
    return { count: s.slides.length, async picture(i, w) { return (await drawn(i, w)).canvas; }, async text(i) { const l = []; let y = null; for (const t of (await drawn(i, 400)).words) { if (y === null || Math.abs(t.y - y) > t.h * 0.5) l.push(''); y = t.y; l[l.length - 1] += t.text; } return l.map((x) => x.trim()).filter(Boolean); }, close: () => s.close() };
  }
  const doc = await openPdf(f, signal);
  return { count: doc.numPages, async text(i) { return paragraphs((await (await doc.getPage(i + 1)).getTextContent()).items).map((p) => p.text); },
    async picture(i, width) { const p = await doc.getPage(i + 1), one = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: width / Math.max(one.width, one.height) }), c = h('canvas', { width: Math.ceil(vp.width), height: Math.ceil(vp.height) }); await p.render({ canvas: c, viewport: vp, background: '#fff' }).promise; return c; },
    close: () => doc.loadingTask.destroy() };
}

/* ---------- showing ---------- */
const legend = (keys) => h('ul', { class: 'legend' }, keys.map(([k, t]) => h('li', {}, h('span', { class: `key ${k}`, 'aria-hidden': 'true', style: `--c:${COLOURS[k]}` }), t)));
const marked = (list, tag) => list.map(([t, c]) => (c ? h(tag, {}, t) : t));
const more = (n, what, f) => h('button', { type: 'button', class: 'btn small', onclick: f }, `Show ${plural(n, what)}`);

// Lines of text, side by side or in one column, with the unchanged parts folded away. This is the view people know from GitHub.
function linesView(a, b, opts) {
  const blocks = diffLines(a, b, opts), report = []; let plus = 0, minus = 0;
  for (const x of blocks) for (const [i, j] of x.pairs || []) { if (i >= 0) { minus++; report.push(`- ${a[i]}`); } if (j >= 0) { plus++; report.push(`+ ${b[j]}`); } }
  const el = h('div', { class: 'scroll difftext', tabindex: '0', role: 'region', 'aria-label': 'Changes line by line' });
  function draw(split) {
    const body = h('tbody'), KEEP = 3; let left = 2500;
    const no = (n) => h('td', { class: 'no' }, n >= 0 ? n + 1 : ''), sign = (t) => h('td', { class: 'sign' }, t, t.trim() && h('span', { class: 'sr' }, t === '+' ? ' added ' : ' removed '));
    const same = ([i, j]) => (split ? h('tr', {}, no(i), h('td', { class: 'code' }, a[i]), no(j), h('td', { class: 'code' }, b[j])) : h('tr', {}, no(i), no(j), sign(' '), h('td', { class: 'code' }, b[j])));
    const rowsOf = (pairs) => {
      const seen = pairs.map(([i, j]) => (i >= 0 && j >= 0 ? words(a[i], b[j]) : [[[a[i] ?? '', false]], [[b[j] ?? '', false]]]));
      if (split) { // lines with no partner stand next to each other, to save room
        const rows = []; let lone = []; const flush = () => { const o = lone.filter((p) => p[0] >= 0), n = lone.filter((p) => p[1] >= 0); for (let k = 0; k < Math.max(o.length, n.length); k++) rows.push([o[k]?.[0] ?? -1, n[k]?.[1] ?? -1, null]); lone = []; };
        pairs.forEach((p, k) => { if (p[0] >= 0 && p[1] >= 0) { flush(); rows.push([...p, seen[k]]); } else lone.push(p); }); flush();
        return rows.map(([i, j, w]) => h('tr', {}, no(i), i < 0 ? h('td', { class: 'none' }) : h('td', { class: 'code gone' }, h('span', { class: 'sr' }, 'Removed: '), w ? marked(w[0], 'del') : a[i]), no(j), j < 0 ? h('td', { class: 'none' }) : h('td', { class: 'code fresh' }, h('span', { class: 'sr' }, 'Added: '), w ? marked(w[1], 'ins') : b[j])));
      }
      return [...pairs.flatMap(([i], k) => (i < 0 ? [] : [h('tr', { class: 'gone' }, no(i), no(-1), sign('−'), h('td', { class: 'code' }, marked(seen[k][0], 'del')))])), ...pairs.flatMap(([, j], k) => (j < 0 ? [] : [h('tr', { class: 'fresh' }, no(-1), no(j), sign('+'), h('td', { class: 'code' }, marked(seen[k][1], 'ins')))]))];
    };
    const paint = (list) => { // returns the rows for these blocks; the rest waits behind a button
      const out = [];
      for (let n = 0; n < list.length; n++) {
        if (left <= 0) { const rest = list.slice(n); const tr = h('tr', { class: 'fold' }, h('td', { colspan: 4 }, more(rest.length, 'more section', () => { left = 2500; tr.replaceWith(...paint(rest)); }))); out.push(tr); break; }
        const x = list[n];
        if (x.pairs) { let p = x.pairs; if (p.length > left + 500) { list = [...list.slice(0, n), { pairs: p.slice(0, left) }, { pairs: p.slice(left), last: x.last }, ...list.slice(n + 1)]; p = list[n].pairs; } left -= p.length; out.push(...rowsOf(p)); continue; }
        const l = x.same, head = x.first ? 0 : KEEP, foot = x.last ? 0 : KEEP;
        if (l.length <= head + foot + 1) { out.push(...l.map(same)); left -= l.length; continue; }
        const mid = l.slice(head, l.length - foot), tr = h('tr', { class: 'fold' }, h('td', { colspan: 4 }, more(mid.length, 'unchanged line', () => { const some = mid.splice(0, 1000), rows = some.map(same); tr.before(...rows); if (mid.length) tr.querySelector('button').textContent = `Show ${plural(mid.length, 'unchanged line')}`; else tr.remove(); rows[0].tabIndex = -1; rows[0].focus(); })));
        out.push(...l.slice(0, head).map(same), tr, ...l.slice(l.length - foot).map(same));
      }
      return out;
    };
    if (blocks.length) { blocks[0].first = true; blocks[blocks.length - 1].last = true; }
    const col = (t) => h('th', { scope: 'col' }, h('span', { class: 'sr' }, t));
    body.append(...paint(blocks));
    el.replaceChildren(h('table', { class: split ? 'lines split' : 'lines' }, h('thead', {}, h('tr', {}, split ? [col('Old line number'), h('th', { scope: 'col' }, 'Old'), col('New line number'), h('th', { scope: 'col' }, 'New')] : [col('Old line number'), col('New line number'), col('Added or removed'), col('Text')])), body));
  }
  let split = window.innerWidth >= 900; draw(split);
  const btn = (t, v) => h('button', { type: 'button', class: 'btn small', 'aria-pressed': String(split === v), onclick: (e) => { split = v; draw(v); for (const o of e.target.parentNode.children) o.setAttribute('aria-pressed', String(o === e.target)); } }, t);
  const bar = h('div', { class: 'row tools' }, h('div', { class: 'segments', role: 'group', 'aria-label': 'Layout' }, btn('Side by side', true), btn('One column', false)));
  return { el: h('div', {}, bar, el), plus, minus, report };
}

function tableView(name, A, B) {
  const d = diffTable(A, B), report = [], rows = [], KEEP = 1; let plus = 0, minus = 0, cells = 0;
  const cols = d.cols.map(([i, j]) => ({ i, j, state: i < 0 ? 'fresh' : j < 0 ? 'gone' : '' })), at = (r, c) => `${letters(c)}${r + 1}`, say = (t) => report.push(name ? `${name}: ${t}` : t);
  for (const c of cols) if (c.state) say(c.state === 'fresh' ? `+ column ${letters(c.j)} ${d.at(1, 0, c.j)}` : `- column ${letters(c.i)} ${d.at(0, 0, c.i)}`);
  const row = (i, j, changed) => h('tr', { class: i < 0 ? 'fresh' : j < 0 ? 'gone' : '' }, h('td', { class: 'no' }, i >= 0 ? i + 1 : ''), h('td', { class: 'no' }, j >= 0 ? j + 1 : ''), h('td', { class: 'sign' }, i < 0 ? '+' : j < 0 ? '−' : ' ', (i < 0 || j < 0) && h('span', { class: 'sr' }, i < 0 ? ' added row' : ' removed row')), cols.map((c) => {
    const x = i >= 0 && c.i >= 0 ? d.at(0, i, c.i) : '', y = j >= 0 && c.j >= 0 ? d.at(1, j, c.j) : '';
    if (c.state) return h('td', { class: c.state }, c.state === 'fresh' ? y : x);
    if (!changed || i < 0 || j < 0 || x === y) return h('td', {}, j < 0 ? x : y);
    return h('td', { class: 'edit' }, x && h('del', {}, x), x && y && ' ', y && h('ins', {}, y));
  }));
  for (const b of d.blocks) for (const [i, j] of b.pairs || []) {
    if (i < 0) { plus++; say(`+ row ${j + 1}: ${cols.map((c) => (c.j >= 0 ? d.at(1, j, c.j) : '')).join(' | ')}`); } else if (j < 0) { minus++; say(`- row ${i + 1}: ${cols.map((c) => (c.i >= 0 ? d.at(0, i, c.i) : '')).join(' | ')}`); } else for (const c of cols) if (!c.state && d.at(0, i, c.i) !== d.at(1, j, c.j)) { cells++; say(`${at(j, c.j)}: was “${d.at(0, i, c.i)}”, now “${d.at(1, j, c.j)}”`); }
  }
  const newCols = cols.filter((c) => c.state).length, total = plus + minus + cells + newCols; let shown = 0;
  const fold = (l) => { const tr = h('tr', { class: 'fold' }, h('td', { colspan: cols.length + 3 }, more(l.length, 'unchanged row', () => { tr.replaceWith(...l.slice(0, 1000).map(([i, j]) => row(i, j)), ...(l.length > 1000 ? [fold(l.slice(1000))] : [])); }))); return tr; };
  d.blocks.forEach((b, n) => {
    if (shown > 3000) return;
    if (b.pairs) { b.pairs.slice(0, 3000).forEach(([i, j]) => rows.push(row(i, j, true))); shown += b.pairs.length; return; }
    const l = b.same, head = n ? KEEP : 1, foot = n === d.blocks.length - 1 ? 0 : KEEP; // the first row is usually the headings, so it stays
    if (l.length <= head + foot + 1) rows.push(...l.map(([i, j]) => row(i, j))); else rows.push(...l.slice(0, head).map(([i, j]) => row(i, j)), fold(l.slice(head, l.length - foot)), ...l.slice(l.length - foot).map(([i, j]) => row(i, j)));
  });
  const sr = (t) => h('th', { scope: 'col' }, h('span', { class: 'sr' }, t));
  return { total, plus, minus, cells, newCols, report, cut: shown > 3000, el: h('div', { class: 'scroll difftable', tabindex: '0', role: 'region', 'aria-label': `Changes in the table ${name}` }, h('table', {}, h('thead', {}, h('tr', {}, sr('Old row'), sr('New row'), sr('Added or removed'), cols.map((c) => h('th', { scope: 'col', class: c.state }, letters(c.j >= 0 ? c.j : c.i), c.state && h('span', { class: 'sr' }, c.state === 'fresh' ? ' added column' : ' removed column'))))), h('tbody', {}, rows))) };
}

/* ---------- the page ---------- */
export default function compare(root) {
  const st = status(), files = [null, null], NAMES = ['Old version', 'New version']; let job = null, close = [];
  const goBtn = h('button', { type: 'button', class: 'btn main', disabled: true, onclick: start }, 'Compare'), stop = h('button', { type: 'button', class: 'btn', hidden: true, onclick: () => job?.abort() }, 'Cancel');
  const bar = h('progress', { max: 1, value: 0, hidden: true, 'aria-label': 'Progress' }), out = h('section', { class: 'results', hidden: true });
  const swap = h('button', { type: 'button', class: 'btn', disabled: true, onclick: () => { files.reverse(); clear(); draw(); st.set('The two files changed places.'); } }, 'Swap old and new');
  const spaces = h('input', { type: 'checkbox', id: newId(), onchange: () => { if (!out.hidden) st.set('Settings changed. Compare again to use them.'); } });
  const slots = NAMES.map((name, n) => {
    const pick = h('input', { type: 'file', class: 'sr', id: newId(), onchange: () => { add([...pick.files], n); pick.value = ''; } }), title = h('strong'), info = h('span');
    const drop = h('label', { class: 'drop', for: pick.id, 'data-n': n }, h('span', { class: 'which' }, name), title, info);
    return { pick, title, info, drop, el: h('div', {}, pick, drop) };
  });
  function draw() { slots.forEach((s, n) => { const f = files[n]; s.title.textContent = f ? f.name : 'Choose a file'; s.info.textContent = f ? `${size(f.size)}. Choose again to change it.` : 'or drop it here'; s.drop.classList.toggle('full', !!f); }); goBtn.disabled = !files[0] || !files[1] || !!job; swap.disabled = !!job || (!files[0] && !files[1]); }
  function clear() { close.forEach((f) => f()); close = []; out.replaceChildren(); out.hidden = true; }
  function add(list, n) { if (job || !list.length) return; if (list.length > 1) { files[0] = list[0]; files[1] = list[1]; } else files[n] = list[0]; clear(); draw(); st.set(files[0] && files[1] ? 'Both files are ready.' : `Now choose the ${files[0] ? 'new' : 'old'} version.`); }
  const finish = (title, facts, report) => {
    const base = `${baseName(files[0].name)}-changes`;
    out.append(h('h2', { tabindex: '-1' }, title), h('p', { class: 'facts' }, facts.join(' ')));
    return h('div', { class: 'row' }, report.length > 0 && h('button', { type: 'button', class: 'btn', onclick: () => save(textBlob(`${NAMES[0]}: ${files[0].name}\r\n${NAMES[1]}: ${files[1].name}\r\n${title}\r\n\r\n${report.join('\r\n')}\r\n`), `${base}.txt`) }, 'Save the list of changes'));
  };
  const picture = (v) => h('button', { type: 'button', class: 'btn', onclick: async () => { try { save(await encode(v().picture(), 'png'), `${baseName(files[0].name)}-changes.png`); } catch (e) { toast(message(e)); } } }, 'Save as a picture');

  async function start() {
    clear(); job = new AbortController(); const { signal } = job, [a, b] = files;
    stop.hidden = bar.hidden = false; bar.removeAttribute('value'); draw(); slots.forEach((s) => { s.el.inert = true; }); stop.focus(); st.set('Comparing…');
    try {
      const old = [a, b].find((f) => OLD[ext(f.name)]); if (old) throw new Error(`${old.name} is in an old Office format. Open it, save it as .${OLD[ext(old.name)]}, and try again.`);
      const [x, y] = await Promise.all([a, b].map((f) => (f.size < 3e8 ? f.arrayBuffer() : null))), equal = x && y && x.byteLength === y.byteLength && same(new Uint8Array(x), new Uint8Array(y));
      if (equal) finish('No changes', ['These two files are exactly the same.'], []);
      else {
        const k = [kindOf(a), kindOf(b)];
        if (k[0] === 'cad' && k[1] === 'cad') await drawings(a, b, signal);
        else if (k.includes('cad')) throw new Error('A DWG or DXF drawing can only be compared with another DWG or DXF. If the other one is a PDF, first change this drawing to PDF with “DWG and DXF drawings”, then compare the two PDFs.');
        else if (k.every((t) => PAGED.includes(t))) await pages(a, b, signal);
        else if (k[0] === 'table' && k[1] === 'table') await tables(a, b);
        else if (k.includes('picture')) throw new Error('A picture can only be compared with another picture, a PDF or a PowerPoint file.');
        else await texts(a, b, signal);
      }
      stopIf(signal); out.hidden = false; st.set('Done.');
    } catch (e) { clear(); if (signal.aborted) st.set('Cancelled.'); else { console.warn(e); st.set(message(e), true); } }
    job = null; stop.hidden = bar.hidden = true; slots.forEach((s) => { s.el.inert = false; }); draw();
    if (document.activeElement === document.body || document.activeElement === stop) (out.hidden ? goBtn : out.querySelector('h2')).focus();
  }
  const same = (p, q) => { for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return false; return true; };
  const count = (n, w) => n > 0 && plural(n, w), join = (l) => { const t = l.filter(Boolean); return t.length ? `${t.join(', ')}.` : ''; };

  async function drawings(a, b, signal) {
    st.set('Comparing the drawings…');
    const r = await work({ old: { buffer: await a.arrayBuffer(), kind: ext(a.name) }, new: { buffer: await b.arrayBuffer(), kind: ext(b.name) } }, signal), n = { old: 0, new: 0, edit: 0 }; r.changes.forEach((c) => n[c.type]++);
    const total = r.changes.length, TYPE = { old: 'Removed', new: 'Added', edit: 'Changed' }, row = finish(total ? plural(total, 'change') : 'No changes in the drawing', [join([n.new && `${n.new} added`, n.old && `${n.old} removed`, n.edit && `${n.edit} changed`]), !total && !r.notes.length && 'The files are stored differently, but every line and text is the same.', ...r.notes].filter(Boolean), r.changes.map((c) => `${TYPE[c.type]}: ${c.text}`));
    const list = h('ol', { class: 'changes' }); let v, shown = 0;
    const some = () => { list.append(...r.changes.slice(shown, shown + 200).map((c, k) => { const i = shown + k; return h('li', {}, h('button', { type: 'button', onclick: () => { v.show(i, true); v.stage.scrollIntoView({ block: 'nearest' }); } }, h('span', { class: `badge ${c.type}` }, TYPE[c.type]), h('span', {}, c.text))); })); shown += 200; rest.hidden = shown >= total; };
    const rest = h('button', { type: 'button', class: 'btn', onclick: () => some() }, 'Show more changes');
    v = viewer({ ...drawingScene(r), name: 'The two drawings on top of each other', boxes: r.changes.map((c) => c.box), tell: (i) => `${i + 1} of ${total}. ${TYPE[r.changes[i].type]}: ${r.changes[i].text}`, onshow: (i) => { while (shown <= i) some(); for (const x of list.querySelectorAll('[aria-current]')) x.removeAttribute('aria-current'); const t = list.children[i].firstChild; t.setAttribute('aria-current', 'true'); list.scrollTop = t.offsetTop - list.offsetTop - 60; }, views: [['all', 'All'], ['only', 'Only changes'], ['a', 'Old'], ['b', 'New']] });
    close.push(v.close); some(); row.append(picture(() => v));
    out.append(...[legend([n.old + n.edit && ['old', 'Removed, or how it was'], n.new + n.edit && ['new', 'Added, or how it is now'], r.items.some((i) => i.state === 'edit') && ['edit', 'Only colour, layer or line style changed'], ['same', 'Not changed']].filter(Boolean)), v.el, total > 0 && [h('h3', {}, 'List of changes'), h('p', {}, 'Choose one to see it in the drawing.'), list, rest], row].flat().filter(Boolean));
  }

  async function pages(a, b, signal) {
    const [A, B] = await Promise.all([readPages(a, signal), readPages(b, signal)]); close.push(A.close, B.close);
    const ta = [], tb = [], all = A.count + B.count; let done = 0;
    for (const [d, t] of [[A, ta], [B, tb]]) for (let i = 0; i < d.count; i++) { stopIf(signal); if (all > 2) { bar.value = done++ / all * 0.4; st.set('Reading the pages…'); } t.push(await d.text(i)); }
    const ja = ta.map((t) => t.join('\n')), jb = tb.map((t) => t.join('\n')), xs = [...ja.keys()], ys = [...jb.keys()];
    // a page added in the middle must not make every later page look changed
    const pairs = A.count === 1 && B.count === 1 ? [[0, 0]] : pairUp(xs, ys, (i, j) => (!ja[i] && !jb[j] ? (i === j ? 0.6 : 0.41) : ja[i] === jb[j] ? 1 : Math.max(alike(ja[i], jb[j]), i === j && A.count === B.count ? 0.45 : 0)));
    const word = kindOf(a) === 'slides' && kindOf(b) === 'slides' ? 'slide' : 'page', Word = word[0].toUpperCase() + word.slice(1), look = [], report = [], single = pairs.length === 1 && !ja[0] && !jb[0];
    for (const [n, [i, j]] of pairs.entries()) {
      stopIf(signal); bar.value = 0.4 + n / pairs.length * 0.6; if (pairs.length > 1) st.set(`Comparing ${word} ${n + 1} of ${pairs.length}…`); await breathe();
      if (i < 0) { look.push({ i, j, places: 1, label: `${Word} ${j + 1}: added` }); report.push(`${Word} ${j + 1} was added`); continue; }
      if (j < 0) { look.push({ i, j, places: 1, label: `Old ${word} ${i + 1}: removed` }); report.push(`${Word} ${i + 1} of the old file was removed`); continue; }
      const [p, q] = await fitted(i, j, 1200), c = comparePictures(p, q, { drawn: false }), m = c.boxes.length; look.push({ i, j, places: m, label: `${Word} ${j + 1}: ${m ? plural(m, 'place') + ' changed' : 'no change'}` }); if (m) report.push(`${Word} ${j + 1}: ${plural(m, 'place')} changed`);
    }
    async function fitted(i, j, w) { // two pictures of the same proportions are brought to the same size
      let [p, q] = [await A.picture(i, w), await B.picture(j, w)]; const r = p.width / p.height / (q.width / q.height); if (Math.abs(r - 1) < 0.01 && p.width !== q.width) { if (p.width > q.width) p = toCanvas(p, { width: q.width, height: q.height }); else q = toCanvas(q, { width: p.width, height: p.height }); } return [p, q];
    }
    const lines = linesView(ta.flat(), tb.flat()), moved = look.filter((l) => l.places), spots = look.reduce((s, l) => s + (l.i >= 0 && l.j >= 0 ? l.places : 0), 0), plus = pairs.filter((p) => p[0] < 0).length, minus = pairs.filter((p) => p[1] < 0).length, hasText = ta.flat().length + tb.flat().length > 0;
    if (lines.report.length) report.push('', 'Words:', ...lines.report);
    const sizes = A.size && B.size && A.size.join() !== B.size.join() && `The old picture is ${A.size.join(' × ')} pixels and the new one is ${B.size.join(' × ')}.`;
    const row = finish(!moved.length ? 'No visible changes' : single ? `${plural(spots, 'place')} changed` : `${moved.length} of ${plural(pairs.length, word)} changed`, [join([!single && count(spots, 'changed place'), count(plus, `${word} `.trim()) && `${plural(plus, word)} added`, minus > 0 && `${plural(minus, word)} removed`]), sizes].filter(Boolean), report);
    const place = h('div', { class: 'pageview' }); let v = null, turn = 0;
    const edge = (g, k, c) => { g.strokeStyle = '#8d8a80'; g.lineWidth = 1 / k; g.strokeRect(0, 0, c.width, c.height); }; // the edge of the paper
    async function show(l) {
      const me = ++turn; let scene, keys;
      if (l.i < 0 || l.j < 0) { const c = l.i < 0 ? await B.picture(l.j, 2200) : await A.picture(l.i, 2200); scene = { width: c.width, height: c.height, boxes: [], paint: (g, k) => { g.drawImage(c, 0, 0); edge(g, k, c); } }; keys = null; } else {
        const [p, q] = await fitted(l.i, l.j, 2200), c = comparePictures(p, q), pic = { all: c.canvas, a: p, b: q };
        scene = { width: c.width, height: c.height, boxes: c.boxes, paint: (g, k, view) => { g.imageSmoothingEnabled = k < 3; g.drawImage(pic[view || 'all'], 0, 0); edge(g, k, c); }, views: [['all', 'Changes'], ['a', 'Old'], ['b', 'New']] };
        keys = [c.kinds.has(0) && ['old', 'Removed'], c.kinds.has(1) && ['new', 'Added'], c.kinds.has(2) && ['edit', 'Changed'], ['same', 'Not changed']].filter(Boolean);
      }
      if (me !== turn) return; v?.close(); v = viewer({ ...scene, name: single ? 'The two pictures on top of each other' : l.label }); place.replaceChildren(keys ? legend(keys) : h('p', {}, h('strong', {}, l.i < 0 ? `This ${word} is only in the new file.` : `This ${word} is only in the old file.`)), v.el);
    }
    const choose = look.length > 1 && select(look.map((l, n) => [n, l.label]), Math.max(0, look.findIndex((l) => l.places)), () => { show(look[choose.value]).catch((e) => st.set(message(e), true)); });
    close.push(() => { turn++; v?.close(); });
    await show(look[Math.max(0, look.findIndex((l) => l.places))]); row.append(picture(() => v));
    const jump = (d) => { const n = look.length; let i = +choose.value; for (let t = 0; t < n; t++) { i = (i + d + n) % n; if (look[i].places) break; } choose.value = i; choose.dispatchEvent(new Event('change')); };
    out.append(...[choose && h('div', { class: 'row' }, field(Word, choose), moved.length > 1 && [h('button', { type: 'button', class: 'btn', onclick: () => jump(-1) }, `Previous changed ${word}`), h('button', { type: 'button', class: 'btn', onclick: () => jump(1) }, `Next changed ${word}`)]), place,
      hasText && [h('h3', {}, 'Changes in the words'), lines.report.length ? lines.el : h('p', {}, 'The words are the same.')], row].flat().filter(Boolean));
  }

  async function tables(a, b) {
    const [A, B] = await Promise.all([readTable(a), readTable(b)]), names = hunks(diff(A.map((s) => s[0]), B.map((s) => s[0]))), views = [], report = [], extra = [];
    for (const x of names) {
      if (x.same) { for (const [i, j] of x.same) views.push([B[j][0], tableView(B[j][0], A[i][1], B[j][1])]); continue; }
      if (x.old.length === 1 && x.new.length === 1) { const [o, n] = [A[x.old[0]], B[x.new[0]]]; if (o[0] || n[0]) { extra.push(`Sheet “${o[0] || a.name}” is now called “${n[0] || b.name}”.`); } views.push([n[0], tableView(n[0], o[1], n[1])]); continue; }
      x.old.forEach((i) => extra.push(`Sheet “${A[i][0]}” was removed.`)); x.new.forEach((j) => extra.push(`Sheet “${B[j][0]}” was added.`));
    }
    const sum = (k) => views.reduce((s, [, v]) => s + v[k], 0), total = sum('total') + extra.length; report.push(...extra, ...views.flatMap(([, v]) => v.report));
    if (views.some(([, v]) => v.cut)) extra.push('There are very many changes, so only the first ones are shown. The list you can save has all of them.');
    const row = finish(total ? plural(total, 'change') : 'No changes in the cells', [join([count(sum('cells'), 'cell') && `${plural(sum('cells'), 'cell')} changed`, sum('plus') && `${plural(sum('plus'), 'row')} added`, sum('minus') && `${plural(sum('minus'), 'row')} removed`, sum('newCols') && `${plural(sum('newCols'), 'column')} added or removed`]), ...extra, !total && 'Only things such as colours, formulas with the same result or column widths may differ.'].filter(Boolean), report);
    for (const [name, v] of views) if (v.total) out.append(name ? h('h3', {}, `Sheet “${name}”`) : '', v.el); out.append(row);
  }

  async function texts(a, b, signal) {
    const get = async (f) => { const k = kindOf(f); if (k === 'word') return toLines(await readWord(f)).filter((l) => l.trim()); if (k === 'table') return (await readTable(f)).flatMap(([, r]) => r.map((x) => x.join('\t'))); if (PAGED.includes(k)) { const d = await readPages(f, signal); try { const l = []; for (let i = 0; i < d.count; i++) { stopIf(signal); l.push(...await d.text(i)); } return l; } finally { d.close(); } } const t = await readText(f); return t === null ? null : toLines(t); };
    const [A, B] = [await get(a), await get(b)];
    if (!A || !B) { finish('These files are different', [`${a.name} is ${size(a.size)} and ${b.name} is ${size(b.size)}.`, 'This site can’t look inside this type of file, so it can only say that they are not the same.'], []); return; }
    const v = linesView(A, B, { spaces: spaces.checked }), total = v.plus + v.minus, mixed = kindOf(a) !== kindOf(b);
    const row = finish(total ? `${plural(v.plus, 'line')} added, ${v.minus} removed` : 'No changes in the text', [total > 0 && 'A changed line counts as one removed and one added.', mixed && 'These are two types of file, so only their words were compared.', !total && (kindOf(a) === 'text' ? 'Only spaces or line endings may differ.' : 'Only things such as fonts, colours or pictures may differ.')].filter(Boolean), v.report);
    out.append(v.el, row);
  }

  const onDrop = (e) => { if (![...(e.dataTransfer?.types || [])].includes('Files')) return; e.preventDefault(); const t = e.target.closest?.('.drop'); slots.forEach((s) => s.drop.classList.toggle('over', e.type === 'dragover' && s.drop === t)); if (e.type === 'drop') add([...e.dataTransfer.files], t ? +t.dataset.n : files[0] && !files[1] ? 1 : 0); };
  for (const t of ['dragover', 'dragleave', 'drop']) document.addEventListener(t, onDrop);
  root.append(h('div', { class: 'filetool compare' }, h('div', { class: 'panes two' }, slots.map((s) => s.el)), h('div', { class: 'field check' }, spaces, h('label', { for: spaces.id }, 'Ignore spaces in text files')), h('div', { class: 'row' }, goBtn, swap, stop, bar), st.el, out,
    h('p', { class: 'private' }, 'Your files stay on this device. Nothing is uploaded.')),
  notes('Works with DWG and DXF drawings, PDF, Word (.docx), Excel (.xlsx), CSV, PowerPoint (.pptx), pictures, and text or code files.', 'Drawings are compared object by object in the main drawing (model space). Layout pages, 3D solids and attached pictures are not compared.', 'PDF pages and pictures are compared by how they look. For scans and photos, both must be lined up the same way, or everything will look changed.', 'In Word files only the words are compared, not fonts, colours or pictures.', 'Check important drawings yourself as well before you build from them.'));
  draw();
  return () => { job?.abort(); clear(); for (const t of ['dragover', 'dragleave', 'drop']) document.removeEventListener(t, onDrop); };
}
