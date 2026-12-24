// Finds watermarks in the drawing instructions of a PDF and takes them out. Everything else on the page stays as it was.
const str = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
const bytes = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]]; // a first, then b
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36) + s.length; };
const flat = (s) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const ESC = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };

function* operators(s) { // yields {op, args, start, end, at}: at is where the operator word itself begins
  let i = 0, args = [], start = -1; const n = s.length, stack = [];
  const push = (v) => { if (stack.length) stack.at(-1).push(v); else args.push(v); };
  while (i < n) {
    const c = s[i];
    if (c <= ' ') { i++; continue; } // spaces, and the zero byte
    if (c === '%') { while (i < n && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
    if (start < 0) start = i;
    if (c === '(') {
      let d = 1, o = ''; i++;
      while (i < n) { const e = s[i++]; if (e === '\\') { const f = s[i++]; if (f >= '0' && f <= '7') { let x = f; while (x.length < 3 && s[i] >= '0' && s[i] <= '7') x += s[i++]; o += String.fromCharCode(parseInt(x, 8) & 255); } else if (f === '\r') { if (s[i] === '\n') i++; } else if (f !== '\n') o += ESC[f] ?? f; } else { if (e === '(') d++; if (e === ')' && !--d) break; o += e; } }
      push({ s: o }); continue;
    }
    if (c === '<' && s[i + 1] === '<') { stack.push(Object.assign([], { dict: 1 })); i += 2; continue; }
    if (c === '<') { const e = s.indexOf('>', i); let x = s.slice(i + 1, e < 0 ? n : e).replace(/[^0-9a-f]/gi, ''); if (x.length % 2) x += '0'; push({ s: x.replace(/../g, (q) => String.fromCharCode(parseInt(q, 16))) }); i = e < 0 ? n : e + 1; continue; }
    if (c === '[') { stack.push([]); i++; continue; }
    if (c === ']' || (c === '>' && s[i + 1] === '>')) { i += c === ']' ? 1 : 2; const v = stack.pop(); if (v) push(v); continue; }
    if (c === '>' || c === ')' || c === '{' || c === '}') { i++; continue; }
    let j = i + 1; while (j < n && !(s[j] <= ' ') && !'()<>[]{}/%'.includes(s[j])) j++;
    const w = s.slice(i, j), at = i; i = j;
    if (c === '/') { push({ n: w.slice(1).replace(/#([0-9a-f]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))) }); continue; }
    if (/^[-+.\d]/.test(w)) { push(parseFloat(w) || 0); continue; }
    if (stack.length || w === 'true' || w === 'false' || w === 'null') { push(w); continue; }
    if (w === 'ID') { const m = /[\s\x00]EI(?=[\s\x00]|$)/g; m.lastIndex = i + 1; const e = m.exec(s); i = e ? e.index + 3 : n; yield { op: 'image', args: [], start, end: i, at: start }; args = []; start = -1; continue; }
    if (w === 'BI') { start = at; args = []; continue; }
    yield { op: w, args, start, end: i, at }; args = []; start = -1;
  }
}

// words: only remove this text; pictures: also remove pictures that are on every page. Returns how many marks were removed.
export function removeWatermarks(doc, lib, { words = '', pictures = false } = {}) {
  const { PDFName, PDFDict, PDFArray, PDFRawStream, PDFStream, PDFNumber, PDFString, PDFHexString, decodePDFRawStream } = lib, ctx = doc.context;
  const N = (n) => PDFName.of(n), get = (d, k) => (d instanceof PDFDict ? ctx.lookup(d.get(N(k))) : undefined), word = (x) => (x instanceof PDFName ? x.decodeText() : x instanceof PDFString || x instanceof PDFHexString ? x.decodeText() : '');
  const nums = (a) => (a instanceof PDFArray ? a.asArray().map((x) => ctx.lookup(x)?.asNumber?.() ?? 0) : null);
  const read = (st) => str(st instanceof PDFRawStream ? decodePDFRawStream(st).decode() : st.getContents());
  const texts = new Map(), fonts = new Map(), items = [], needle = flat(words);

  function layerIsMark(oc, depth = 0) { if (!(oc instanceof PDFDict) || depth > 2) return false; if (/water\s*mark/i.test(word(get(oc, 'Name')))) return true; const g = get(oc, 'OCGs'); return g instanceof PDFArray ? g.asArray().some((x) => layerIsMark(ctx.lookup(x), depth + 1)) : layerIsMark(g, depth + 1); }
  function fontOf(res, name) {
    const f = get(get(res, 'Font'), name); if (!f) return (s) => s; if (fonts.has(f)) return fonts.get(f);
    const wide = word(get(f, 'Subtype')) === 'Type0', map = new Map(), tu = get(f, 'ToUnicode'), u16 = (x) => (x.match(/.{4}/g) || []).map((q) => String.fromCharCode(parseInt(q, 16))).join('');
    if (tu instanceof PDFStream) try {
      const t = read(tu);
      for (const [, b] of t.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const [, a, c] of b.matchAll(/<\s*([0-9a-f]+)\s*>\s*<\s*([0-9a-f]+)\s*>/gi)) map.set(parseInt(a, 16), u16(c));
      for (const [, b] of t.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const [, a, z, c, l] of b.matchAll(/<\s*([0-9a-f]+)\s*>\s*<\s*([0-9a-f]+)\s*>\s*(?:<\s*([0-9a-f]+)\s*>|\[([^\]]*)\])/gi)) {
        const p = parseInt(a, 16), q = Math.min(parseInt(z, 16), p + 65535), many = l?.match(/[0-9a-f]+/gi);
        for (let i = p; i <= q; i++) map.set(i, many ? u16(many[i - p] || '') : u16(c.slice(0, -4)) + String.fromCharCode(parseInt(c.slice(-4), 16) + i - p));
      }
    } catch { /* read as plain letters */ }
    const go = (s) => { let o = ''; if (wide) for (let i = 0; i + 1 < s.length; i += 2) o += map.get(s.charCodeAt(i) * 256 + s.charCodeAt(i + 1)) ?? '\ufffd'; else for (const c of s) o += map.get(c.charCodeAt(0)) ?? c; return o; };
    fonts.set(f, go); return go;
  }

  function walk(key, s, res, g0, page, depth) {
    let g = { ...g0 }, tm = [1, 0, 0, 1, 0, 0], lm = tm, unit = null, seg = '', count = 0, from = 0; const saved = [], marks = [];
    const add = (it) => { items.push({ key, page, alpha: g.alpha, sure: g.sure || marks.some(Boolean), ...it }); return items.at(-1); };
    const show = (o, t) => {
      const m = mul(tm, g.ctm), h = Math.hypot(m[2], m[3]) * Math.abs(g.size), a = Math.atan2(m[1], m[0]), v = -m[4] * Math.sin(a) + m[5] * Math.cos(a);
      if (!unit || Math.abs(unit.angle - a) > 0.01 || Math.abs(unit.h - h) > 0.5 || Math.abs(unit.v - v) > h * 0.3 || unit.alpha !== g.alpha) unit = add({ kind: 'text', text: '', angle: a, h, v, cuts: [] });
      unit.text += t; unit.cuts.push([o.start, o.end, o.op === "'" ? 'T*' : o.op === '"' ? `${o.args[0]} Tw ${o.args[1]} Tc T*` : '']);
    };
    const paint = (o) => { if (seg) add({ kind: 'path', sig: hash(seg + g.ctm.map((x) => x.toFixed(1))), count, cuts: [[o.at, o.end, 'n']] }); seg = ''; count = 0; };
    for (const o of operators(s)) {
      const a = o.args;
      switch (o.op) {
        case 'q': saved.push({ ...g }); break;
        case 'Q': g = saved.pop() || g; break;
        case 'cm': if (a.length === 6) g.ctm = mul(a, g.ctm); break;
        case 'gs': { const d = get(get(res, 'ExtGState'), a[0]?.n), n = [get(d, 'ca'), get(d, 'CA')].filter((x) => x instanceof PDFNumber).map((x) => x.asNumber()); if (n.length) g.alpha = Math.min(...n); if (get(d, 'SMask') instanceof PDFDict) g.alpha = Math.min(g.alpha, 0.5); break; }
        case 'BMC': marks.push(/^watermark$/i.test(a[0]?.n)); break;
        case 'BDC': {
          const p = a[1]?.dict ? null : get(get(res, 'Properties'), a[1]?.n), tag = a[0]?.n; let sure = tag === 'Watermark';
          if (a[1]?.dict) { for (let i = 0; i + 1 < a[1].length; i += 2) if (a[1][i]?.n === 'Subtype' && a[1][i + 1]?.n === 'Watermark') sure = true; } else if (word(get(p, 'Subtype')) === 'Watermark') sure = true;
          if (tag === 'OC' && layerIsMark(p)) sure = true; marks.push(sure); break;
        }
        case 'EMC': marks.pop(); break;
        case 'BT': tm = lm = [1, 0, 0, 1, 0, 0]; break;
        case 'Tf': g.font = fontOf(res, a[0]?.n); g.size = a[1] || 0; break;
        case 'TL': g.lead = a[0]; break;
        case 'Tm': if (a.length === 6) tm = lm = a; break;
        case 'TD': g.lead = -a[1]; // falls through
        case 'Td': tm = lm = mul([1, 0, 0, 1, a[0] || 0, a[1] || 0], lm); break;
        case 'T*': tm = lm = mul([1, 0, 0, 1, 0, -(g.lead || 0)], lm); break;
        case 'Tj': show(o, g.font(a[0]?.s || '')); break;
        case "'": case '"': tm = lm = mul([1, 0, 0, 1, 0, -(g.lead || 0)], lm); show(o, g.font(a.at(-1)?.s || '')); break;
        case 'TJ': show(o, (Array.isArray(a[0]) ? a[0] : []).map((x) => (typeof x === 'number' ? (x < -200 ? ' ' : '') : g.font(x?.s || ''))).join('')); break;
        case 'm': case 'l': case 'c': case 'v': case 'y': case 're': case 'h': if (!seg) from = o.start; if (count < 4000) seg += o.op + a.map((x) => (+x).toFixed(1)).join(); count++; break;
        case 'f': case 'F': case 'f*': case 'S': case 's': case 'B': case 'B*': case 'b': case 'b*': paint(o); break;
        case 'n': seg = ''; count = 0; break;
        case 'image': add({ kind: 'image', sig: hash(s.slice(o.start, o.end)), cuts: [[o.start, o.end, '']] }); break;
        case 'Do': {
          const x = get(get(res, 'XObject'), a[0]?.n); if (!(x instanceof PDFStream)) break; const sure = g.sure || marks.some(Boolean) || layerIsMark(get(x.dict, 'OC'));
          if (word(get(x.dict, 'Subtype')) !== 'Form') { if (!texts.has(x)) texts.set(x, `${get(x.dict, 'Width')}x${get(x.dict, 'Height')}:${hash(str(x.getContents().subarray(0, 20000)))}`); add({ kind: 'image', sure, sig: texts.get(x), cuts: [[o.start, o.end, '']] }); break; }
          if (depth > 8) break; let body; try { body = texts.get(x) ?? read(x); } catch { break; } texts.set(x, body);
          walk(x, body, get(x.dict, 'Resources') || res, { ...g, ctm: mul(nums(get(x.dict, 'Matrix')) || [1, 0, 0, 1, 0, 0], g.ctm), sure }, page, depth + 1); break;
        }
        default:
      }
    }
  }

  const pages = doc.getPages(), bodies = []; let removed = 0; const touched = new Set();
  pages.forEach((p, i) => {
    const c = ctx.lookup(p.node.get(N('Contents'))), list = c instanceof PDFArray ? c.asArray().map((x) => ctx.lookup(x)) : c ? [c] : [];
    let body; try { body = list.map(read).join('\n'); } catch { body = null; } bodies.push(body);
    if (body) walk(i, body, p.node.Resources(), { ctm: [1, 0, 0, 1, 0, 0], alpha: 1, sure: false, size: 0, font: (s) => s, lead: 0 }, i, 0);
    const an = p.node.Annots(); if (an && !needle) for (let j = an.size() - 1; j >= 0; j--) if (word(get(ctx.lookup(an.get(j)), 'Subtype')) === 'Watermark') { an.remove(j); removed++; touched.add(i); }
  });

  const seen = new Map(), n = pages.length, sig = (t) => (t.kind === 'text' ? `t${flat(t.text)}|${Math.round(t.angle * 20)}` : t.kind + t.sig);
  for (const t of items) { const k = sig(t); if (!seen.has(k)) seen.set(k, new Set()); seen.get(k).add(t.page); }
  const isMark = (t) => {
    if (t.sure && !needle) return true;
    const on = seen.get(sig(t)).size, most = n > 1 && on >= Math.max(2, n * 0.8), clear = t.alpha < 0.9;
    if (t.kind === 'text') {
      const f = flat(t.text), turn = Math.abs(t.angle * 180 / Math.PI) % 90, slant = turn > 10 && turn < 80; if (!f) return false;
      if (needle) return f === needle || (f.length % needle.length === 0 && f === needle.repeat(f.length / needle.length)) || (f.length > 2 && needle.includes(f) && (slant || clear || t.h >= 18));
      return t.h >= 18 && ((slant && (n === 1 || on >= Math.max(2, n * 0.5))) || (clear && most));
    }
    if (needle) return false;
    if (t.kind === 'path') return clear && most && t.count >= 20; // letters drawn as shapes
    return most && (clear || pictures);
  };
  const cuts = new Map(), counted = new Set();
  for (const t of items) if (isMark(t)) { if (!cuts.has(t.key)) cuts.set(t.key, new Map()); for (const c of t.cuts) cuts.get(t.key).set(c[0], c); touched.add(t.page); const id = `${t.page}|${sig(t)}`; if (!counted.has(id)) { counted.add(id); removed++; } }
  for (const [key, map] of cuts) {
    const s = typeof key === 'number' ? bodies[key] : texts.get(key); let out = '', at = 0;
    for (const [a, b, put] of [...map.values()].sort((x, y) => x[0] - y[0])) { out += `${s.slice(at, a)} ${put} `; at = b; } out += s.slice(at);
    if (typeof key === 'number') pages[key].node.set(N('Contents'), ctx.register(ctx.flateStream(bytes(out))));
    else { const d = {}; for (const [k, v] of key.dict.entries()) if (!/^\/(Length|Filter|DecodeParms)$/.test(k.toString())) d[k.decodeText()] = v; const ref = ctx.getObjectRef(key), made = ctx.flateStream(bytes(out), d); if (ref) ctx.assign(ref, made); }
  }
  return { removed, pages: touched.size, words: items.some((t) => t.kind === 'text' && flat(t.text)) };
}
