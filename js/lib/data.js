// CSV, and turning nested data into rows and back.

export function parseCSV(text, sep) {
  const s = text.replace(/^\uFEFF/, '');
  if (!sep) {
    const line = s.replace(/"[^"]*"/g, '').split(/\r?\n/)[0];
    sep = [',', '\t', ';', '|'].map((c) => [line.split(c).length, c]).sort((a, b) => b[0] - a[0])[0][1];
  }
  const rows = [];
  let row = [], cell = '', quoted = false, started = false;
  const endCell = () => { row.push(cell); cell = ''; started = false; };
  const endRow = () => { endCell(); if (row.length > 1 || row[0] !== '') rows.push(row); row = []; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && !started) { quoted = started = true; }
    else if (c === sep) endCell();
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; endRow(); }
    else { cell += c; started = true; }
  }
  if (quoted) throw new Error('A quotation mark in this table is never closed.');
  if (cell || row.length) endRow();
  return rows;
}

export function toCSV(rows, sep = ',') {
  return rows.map((r) => r.map((v) => {
    const t = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return t.includes(sep) || /["\r\n]/.test(t) || /^\s|\s$/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  }).join(sep)).join('\r\n');
}

// "007", long ids and phone numbers stay text, so nothing is lost.
export function guessType(v) {
  const t = v.trim();
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(t) && t.replace(/\D/g, '').length <= 15) return Number(t);
  return v;
}

export function rowsToObjects(rows, typed = true) {
  if (!rows.length) return [];
  const seen = {};
  const head = rows[0].map((h, i) => {
    const k = String(h ?? '').trim() || `column${i + 1}`;
    seen[k] = (seen[k] || 0) + 1;
    return seen[k] > 1 ? `${k}_${seen[k]}` : k;
  });
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => {
    const v = r[i] ?? '';
    return [h, typed && typeof v === 'string' ? guessType(v) : v];
  })));
}

const isObj = (v) => v !== null && typeof v === 'object' && !(v instanceof Date);
const flatten = (o, pre = '', out = {}) => {
  for (const [k, v] of Object.entries(o)) {
    if (isObj(v) && !Array.isArray(v) && Object.keys(v).length) flatten(v, pre + k + '.', out);
    else out[pre + k] = v;
  }
  return out;
};

export function dataToRows(data) {
  let d = data;
  // {"people": [...]} means the list inside; unwrap single wrappers such as an XML root.
  while (isObj(d) && !Array.isArray(d) && Object.keys(d).length === 1 && isObj(Object.values(d)[0])) d = Object.values(d)[0];
  if (!isObj(d)) d = [d];
  const list = Array.isArray(d) ? d : [d];
  if (list.length && list.every(Array.isArray)) return list;
  const flat = list.map((x) => (isObj(x) && !Array.isArray(x) ? flatten(x) : { value: x }));
  const head = [...new Set(flat.flatMap(Object.keys))];
  return [head, ...flat.map((o) => head.map((h) => (Object.hasOwn(o, h) ? o[h] : '')))];
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const tag = (k) => { const t = k.trim().replace(/[^\p{L}\p{N}_.-]+/gu, '_') || 'item'; return /^[\p{L}_]/u.test(t) ? t : '_' + t; };

export function toXML(data) {
  const write = (name, v, pad) => {
    if (Array.isArray(v)) return v.length ? v.map((x) => write(name, x, pad)).join('') : `${pad}<${name}/>\n`;
    if (isObj(v)) {
      const attrs = Object.entries(v).filter(([k, x]) => k[0] === '@' && !isObj(x)).map(([k, x]) => ` ${tag(k.slice(1))}="${esc(x)}"`).join('');
      const kids = Object.entries(v).filter(([k, x]) => !(k[0] === '@' && !isObj(x)));
      if (kids.length === 1 && kids[0][0] === '#text') return `${pad}<${name}${attrs}>${esc(kids[0][1])}</${name}>\n`;
      const body = kids.map(([k, x]) => (k === '#text' ? `${pad}  ${esc(x)}\n` : write(tag(k), x, pad + '  '))).join('');
      return body ? `${pad}<${name}${attrs}>\n${body}${pad}</${name}>\n` : `${pad}<${name}${attrs}/>\n`;
    }
    const t = v instanceof Date ? v.toISOString() : v;
    return t === null || t === undefined || t === '' ? `${pad}<${name}/>\n` : `${pad}<${name}>${esc(t)}</${name}>\n`;
  };
  const keys = isObj(data) && !Array.isArray(data) ? Object.keys(data) : [];
  const single = keys.length === 1 && !Array.isArray(data[keys[0]]) && !/^[@#]/.test(keys[0]);
  const body = single ? write(tag(keys[0]), data[keys[0]], '') : write('root', Array.isArray(data) ? { item: data } : data, '');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + body;
}

export function fromXML(text) {
  const doc = new DOMParser().parseFromString(text.trim(), 'application/xml');
  const err = doc.querySelector('parsererror');
  if (err) throw new Error('This XML is not well formed. ' + (err.textContent.match(/error on line \d+[^\n]*/) || [''])[0]);
  const read = (el) => {
    const out = {};
    for (const a of el.attributes) out['@' + a.name] = a.value;
    for (const c of el.children) {
      const v = read(c);
      if (Object.hasOwn(out, c.nodeName)) { if (!Array.isArray(out[c.nodeName])) out[c.nodeName] = [out[c.nodeName]]; out[c.nodeName].push(v); } else out[c.nodeName] = v;
    }
    const t = [...el.childNodes].filter((n) => n.nodeType === 3 || n.nodeType === 4).map((n) => n.data).join('').trim();
    if (!Object.keys(out).length) return guessType(t);
    if (t) out['#text'] = guessType(t);
    return out;
  };
  return { [doc.documentElement.nodeName]: read(doc.documentElement) };
}
