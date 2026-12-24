import { h, field, select, status, copyButton, notes, textTool, save, message, sayLater } from '../ui.js';
import { CASES, ENCODINGS, recode, toMorse, fromMorse, countText } from '../lib/text.js';
import { convertBase, toRoman, fromRoman, toWords } from '../lib/numbers.js';
import { parseCSV, toCSV, rowsToObjects, dataToRows, toXML, fromXML } from '../lib/data.js';

export function letterCase(root, tool, params) {
  const count = h('p', { class: 'formula' });
  textTool(root, { to: Object.entries(CASES).map(([k, v]) => [k, v[0]]), start: { to: 'title', text: 'the quick brown fox jumps over the lazy dog' }, run: (s, _, to) => CASES[to][1](s), file: () => ['text.txt', 'text/plain'],
    after: (_, input) => { const c = countText(input); count.textContent = `${c.words} words, ${c.characters} characters, ${c.lines} lines`; } }, params);
  root.append(count);
}

export function encode(root, tool, params) {
  const list = Object.entries(ENCODINGS).map(([k, v]) => [k, v[0]]);
  textTool(root, { from: list, to: list, start: { from: 'text', to: 'base64', text: 'Hello, world!' }, run: recode, file: () => ['result.txt', 'text/plain'] }, params);
  root.append(notes('These codes only change how text is written. They do not hide or protect it.', 'Text is read and written as UTF-8, so every language and emoji works.'));
}

export function morse(root, tool, params) {
  let ctx = null;
  const play = h('button', { type: 'button', class: 'btn', onclick: () => {
    if (ctx) { ctx.close(); ctx = null; play.textContent = 'Listen'; return; }
    const code = t.to.value === 'morse' ? t.output.value : t.input.value;
    if (!code) return;
    ctx = new AudioContext(); const mine = ctx, osc = ctx.createOscillator(), gain = ctx.createGain(), u = 0.08;
    osc.frequency.value = 600; gain.gain.value = 0; osc.connect(gain).connect(ctx.destination);
    let at = ctx.currentTime + 0.1;
    for (const c of code) {
      if (c === '.' || c === '-') { const d = c === '.' ? u : 3 * u; gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(0.3, at + 0.005); gain.gain.setValueAtTime(0.3, at + d - 0.005); gain.gain.linearRampToValueAtTime(0, at + d); at += d + u; } else if (c === ' ') at += 2 * u; else if (c === '/') at += 2 * u;
    }
    osc.start(); osc.stop(at + 0.1); play.textContent = 'Stop';
    osc.onended = () => { if (ctx === mine) { ctx.close(); ctx = null; play.textContent = 'Listen'; } };
  } }, 'Listen');
  const list = [['text', 'Text'], ['morse', 'Morse code']];
  const t = textTool(root, { from: list, to: list, start: { from: 'text', to: 'morse', text: 'SOS' }, controls: [play],
    run: (s, a, b) => (a === b ? s : a === 'text' ? toMorse(s) : fromMorse(s)), after: () => { if (ctx) play.click(); } }, params);
  // The two lists always point in opposite directions.
  for (const [x, y] of [[t.from, t.to], [t.to, t.from]]) x.addEventListener('change', () => { if (x.value === y.value) { y.value = x.value === 'text' ? 'morse' : 'text'; t.go(); } });
  root.append(notes('In Morse, put a space between letters and a / between words.', 'Accents are dropped, because standard Morse has no signals for them.'));
  return () => ctx?.close();
}

const parse = {
  json: (s) => { try { return JSON.parse(s.replace(/^\uFEFF/, '')); } catch (e) { throw new Error(`This is not valid JSON. ${e.message}`); } },
  yaml: async (s) => { const y = await import('../../vendor/js-yaml/js-yaml.mjs'); try { return y.load(s); } catch (e) { throw new Error(`This is not valid YAML. ${e.reason || e.message}${e.mark ? ` (line ${e.mark.line + 1})` : ''}`); } },
  xml: (s) => fromXML(s), csv: (s) => rowsToObjects(parseCSV(s)), tsv: (s) => rowsToObjects(parseCSV(s, '\t')),
};
const write = (indent) => ({
  json: (d) => JSON.stringify(d, null, indent === 'none' ? 0 : indent === 'tab' ? '\t' : +indent),
  yaml: async (d) => (await import('../../vendor/js-yaml/js-yaml.mjs')).dump(d, { lineWidth: -1 }),
  xml: toXML, csv: (d) => toCSV(dataToRows(d)), tsv: (d) => toCSV(dataToRows(d), '\t'),
});
const FORMATS = [['json', 'JSON'], ['yaml', 'YAML'], ['xml', 'XML'], ['csv', 'CSV'], ['tsv', 'TSV (tabs)']];
export function dataFormat(root, tool, params) {
  const fix = (v) => (v === 'yml' ? 'yaml' : v);
  const p = new URLSearchParams([...params].map(([k, v]) => [k, fix(v)]));
  const indent = select([['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tab'], ['none', 'One line']], '2', () => t.go());
  const box = field('JSON spacing', indent);
  const samples = { json: '[\n  { "name": "Asha", "city": "Pune", "age": 31 },\n  { "name": "Ben", "city": "Leeds", "age": 27 }\n]', yaml: '- name: Asha\n  city: Pune\n- name: Ben\n  city: Leeds\n', xml: '<people>\n  <person id="1"><name>Asha</name></person>\n  <person id="2"><name>Ben</name></person>\n</people>', csv: 'name,city,age\nAsha,Pune,31\nBen,Leeds,27', tsv: 'name\tcity\nAsha\tPune\nBen\tLeeds' };
  const start = p.get('from') || 'json';
  const t = textTool(root, { from: FORMATS, to: FORMATS, start: { from: 'json', to: 'csv', text: samples[start] || samples.json }, inLabel: 'Paste your data, or open a file', controls: [box],
    open: '.json,.yaml,.yml,.xml,.csv,.tsv,.txt', detect: (e) => (FORMATS.some(([f]) => f === fix(e)) ? fix(e) : null),
    run: async (s, a, b) => { const out = await write(indent.value)[b](await parse[a](s)); box.hidden = b !== 'json'; return out ?? ''; },
    file: (to) => [`data.${to}`, { json: 'application/json', xml: 'application/xml', csv: 'text/csv', tsv: 'text/tab-separated-values' }[to] || 'text/plain'] }, p);
  box.hidden = t.to.value !== 'json';
  root.append(notes('The first row of a CSV or TSV must hold the column names.', 'Nested data becomes columns such as address.city. Codes with leading zeros, such as 007, stay as they are.', 'In XML, attributes are written with an @ in front. YAML comments are not kept.', 'JSON numbers longer than about 15 digits can lose their last digits. Put quotes around long ID numbers.'));
}

const simple = (root, { label, value, hint, run, controls = [], outLabel }) => {
  const st = status();
  const input = h('input', { type: 'text', value, autocomplete: 'off', spellcheck: 'false', oninput: () => go() });
  const out = h('output', { class: 'answer' });
  function go() {
    try { out.textContent = input.value.trim() ? run(input.value) : ''; st.set(''); input.removeAttribute('aria-invalid'); if (out.textContent) sayLater(out.textContent); } catch (e) { out.textContent = ''; st.set(message(e), true); input.setAttribute('aria-invalid', 'true'); }
    btn.disabled = !out.textContent;
  }
  const btn = copyButton(() => out.textContent, 'Copy', `Copy the ${outLabel}`);
  root.append(h('div', { class: 'row lead' }, field(label, input, hint), controls), st.el, h('div', { class: 'big' }, out, btn));
  go(); return go;
};
export function roman(root) {
  simple(root, { label: 'Number or Roman numeral', value: '2026', hint: 'From 1 to 3,999, or I to MMMCMXCIX', outLabel: 'answer', run: (s) => (/^[\d,\s]+$/.test(s) ? toRoman(Number(s.replace(/[,\s]/g, ''))) : fromRoman(s).toLocaleString('en')) });
}
export function numberWords(root) {
  let go; const sys = select([['western', 'Thousands, millions, billions'], ['indian', 'Thousands, lakhs, crores']], 'western', () => go());
  go = simple(root, { label: 'Number', value: '1,250,000', outLabel: 'words', controls: [field('Counting style', sys)], run: (s) => { const w = toWords(s, sys.value); return w[0].toUpperCase() + w.slice(1); } });
}

export function numberBase(root, tool, params) {
  const st = status(), name = { decimal: 10, binary: 2, octal: 8, hex: 16, hexadecimal: 16 };
  const boxes = [[2, 'Binary (base 2)'], [8, 'Octal (base 8)'], [10, 'Decimal (base 10)'], [16, 'Hexadecimal (base 16)']].map(([b, l]) => ({ l, base: () => b, el: h('input', { type: 'text', class: 'num', autocomplete: 'off', spellcheck: 'false' }) }));
  const other = select(Array.from({ length: 35 }, (_, i) => [String(i + 2), `Base ${i + 2}`]), '36', () => go(src));
  boxes.push({ l: 'Another base', base: () => +other.value, el: h('input', { type: 'text', class: 'num', autocomplete: 'off', spellcheck: 'false' }) });
  let src = boxes[2]; src.el.value = '255';
  function go(from) {
    src = from.el === boxes[4].el && document.activeElement === other ? boxes[2] : from;
    try {
      for (const b of boxes) { if (b !== src) b.el.value = convertBase(src.el.value, src.base(), b.base()); b.el.removeAttribute('aria-invalid'); }
      st.set('');
    } catch (e) { st.set(e.message, true); src.el.setAttribute('aria-invalid', 'true'); for (const b of boxes) if (b !== src) b.el.value = ''; }
  }
  for (const b of boxes) b.el.addEventListener('input', () => go(b));
  root.append(h('div', { class: 'stackform' }, boxes.map((b, i) => h('div', { class: 'row' }, field(b.l, b.el), i === 4 && field('Which base', other), copyButton(() => b.el.value, 'Copy', `Copy ${b.l}`)))), st.el, notes('Type in any box and the others follow.', 'Whole numbers of any length are exact. Decimal points are not supported.'));
  go(src);
  const first = boxes.find((b) => b.base() === name[params.get('from')]);
  if (first) queueMicrotask(() => first.el.focus());
}

export function qr(root) {
  const st = status(), box = h('div', { class: 'qr' });
  const text = h('textarea', { rows: 4, value: 'https://example.com', oninput: () => go() });
  const level = select([['L', 'Low (smallest code)'], ['M', 'Medium'], ['Q', 'High'], ['H', 'Highest (survives scuffs)']], 'M', () => go());
  let svg = '', turn = 0;
  const png = () => new Promise((ok) => {
    const i = new Image(); i.onload = () => { const c = h('canvas', { width: 1200, height: 1200 }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 1200); x.imageSmoothingEnabled = false; x.drawImage(i, 0, 0, 1200, 1200); c.toBlob(ok, 'image/png'); URL.revokeObjectURL(i.src); };
    i.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  });
  const b1 = h('button', { type: 'button', class: 'btn main', onclick: async () => save(await png(), 'qr-code.png') }, 'Download PNG');
  const b2 = h('button', { type: 'button', class: 'btn', onclick: () => save(new Blob([svg], { type: 'image/svg+xml' }), 'qr-code.svg') }, 'Download SVG');
  async function go() {
    const me = ++turn;
    const { default: make } = await import('../../vendor/qrcode-generator/qrcode.mjs');
    if (me !== turn) return;
    svg = ''; box.replaceChildren();
    if (text.value) {
      try {
        make.stringToBytes = (s) => [...new TextEncoder().encode(s)];
        const q = make(0, level.value); q.addData(text.value, 'Byte'); q.make();
        const n = q.getModuleCount(); let d = '';
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
        svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${(n + 8) * 10}" height="${(n + 8) * 10}" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path d="${d}"/></svg>`;
        box.append(h('img', { src: 'data:image/svg+xml,' + encodeURIComponent(svg), alt: `QR code for: ${text.value.slice(0, 100)}` })); st.set('');
      } catch { st.set('That is too long for a QR code. Shorten the text or choose a lower strength.', true); }
    }
    b1.disabled = b2.disabled = !svg;
  }
  root.append(h('div', { class: 'panes' }, h('div', { class: 'pane' }, field('Link or text', text), field('Damage resistance', level), st.el, h('div', { class: 'row' }, b1, b2)), h('div', { class: 'pane' }, box)), notes('The code holds the text itself. It never expires, and nobody can track who scans it.', 'Test it with your phone before you print many copies.'));
  go();
}

export function hash(root) {
  const st = status(), body = h('tbody'); let turn = 0;
  const text = h('textarea', { rows: 4, value: 'Hello', oninput: () => { go(new TextEncoder().encode(text.value), 'the text above'); } });
  const file = h('input', { type: 'file', onchange: async () => {
    const f = file.files[0]; if (!f) return; st.set('Reading…');
    try { if (f.size > 1.5e9) throw new Error('This file is too big. The limit here is about 1.5 GB.'); await go(await f.arrayBuffer(), f.name); } catch (e) { st.set(message(e), true); }
  } });
  const check = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', oninput: () => compare() }), match = h('p', { class: 'status', role: 'status' });
  let sums = [];
  function compare() { const v = check.value.trim().toLowerCase(); const hit = sums.find(([, s]) => s === v); match.textContent = !v ? '' : hit ? `Match. This is the ${hit[0]}.` : 'No match.'; match.classList.toggle('bad', !!v && !hit); }
  async function go(bytes, what) {
    const me = ++turn;
    if (!crypto.subtle) { st.set('Hashes need a secure (https) page.', true); return; }
    const res = await Promise.all(['SHA-256', 'SHA-384', 'SHA-512', 'SHA-1'].map(async (a) => [a, [...new Uint8Array(await crypto.subtle.digest(a, bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')]));
    if (me !== turn) return;
    sums = res; st.set(`Showing the hashes of ${what}.`); compare();
    body.replaceChildren(...sums.map(([n, s]) => h('tr', {}, h('th', { scope: 'row' }, n), h('td', {}, h('code', {}, s)), h('td', {}, copyButton(() => s, 'Copy', `Copy ${n}`)))));
  }
  root.append(h('div', { class: 'row lead' }, field('Text', text), field('Or a file', file)), st.el, h('div', { class: 'scroll' }, h('table', {}, h('caption', {}, 'Hashes'), h('thead', { class: 'sr' }, h('tr', {}, ['Type', 'Hash', 'Copy'].map((t) => h('th', { scope: 'col' }, t)))), body)),
    field('Compare with a hash you were given', check), match, notes('A hash can’t be turned back into the text.', 'SHA-1 is old and can be faked. Use it only to check files, not for security.'));
  go(new TextEncoder().encode(text.value), 'the text above');
}
