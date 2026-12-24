// Text conversions. Each one takes text and returns text, or throws an Error whose message is shown.

const words = (s) => s
  .replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2')
  .match(/[\p{L}\p{N}]+/gu) || [];
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const perLine = (f) => (s) => s.split('\n').map(f).join('\n');
const SMALL = /^(a|an|and|as|at|but|by|for|if|in|nor|of|on|or|so|the|to|up|yet)$/i;

export const CASES = {
  upper: ['UPPER CASE', (s) => s.toUpperCase()],
  lower: ['lower case', (s) => s.toLowerCase()],
  sentence: ['Sentence case', (s) => s.toLowerCase().replace(/(^|[.!?]\s+|\n\s*)(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/\bi\b/g, 'I')],
  title: ['Title Case', perLine((l) => {
    const parts = l.split(/(\s+)/), last = parts.findLastIndex((w) => w.trim());
    const first = parts.findIndex((w) => w.trim());
    return parts.map((w, i) => (i !== first && i !== last && SMALL.test(w) ? w.toLowerCase()
      : w.toLowerCase().replace(/\p{L}/u, (c) => c.toUpperCase()))).join('');
  })],
  camel: ['camelCase', perLine((l) => words(l).map((w, i) => (i ? cap(w) : w.toLowerCase())).join(''))],
  pascal: ['PascalCase', perLine((l) => words(l).map(cap).join(''))],
  snake: ['snake_case', perLine((l) => words(l).join('_').toLowerCase())],
  kebab: ['kebab-case', perLine((l) => words(l).join('-').toLowerCase())],
  constant: ['CONSTANT_CASE', perLine((l) => words(l).join('_').toUpperCase())],
};

const enc = new TextEncoder();
const utf8 = (bytes) => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new Error('The result is not readable text. It may be a file, not words.'); }
};
const bytesToB64 = (b) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
function b64ToBytes(s) {
  const t = s.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (/[^A-Za-z0-9+/]/.test(t) || t.length % 4 === 1) throw new Error('This is not valid Base64.');
  return Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
}
const parseBytes = (s, re, base, name) => {
  const parts = s.trim().split(/[\s,]+/).filter(Boolean);
  if (parts.some((p) => !re.test(p) || parseInt(p, base) > 255)) throw new Error(`This is not valid ${name}.`);
  return Uint8Array.from(parts, (p) => parseInt(p, base));
};
const joinBits = (s, size) => (/\s/.test(s.trim()) ? s : s.replace(new RegExp(`(.{${size}})(?=.)`, 'g'), '$1 '));

// name: [label, text -> encoded, encoded -> text]
export const ENCODINGS = {
  text: ['Plain text', (s) => s, (s) => s],
  base64: ['Base64', (s) => bytesToB64(enc.encode(s)), (s) => utf8(b64ToBytes(s))],
  base64url: ['Base64 for URLs', (s) => bytesToB64(enc.encode(s)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), (s) => utf8(b64ToBytes(s))],
  url: ['URL encoding (%20)', (s) => encodeURIComponent(s.toWellFormed ? s.toWellFormed() : s), (s) => {
    try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { throw new Error('There is a broken % code in this text.'); }
  }],
  hex: ['Hexadecimal', (s) => [...enc.encode(s)].map((b) => b.toString(16).padStart(2, '0')).join(' '),
    (s) => utf8(parseBytes(joinBits(s.replace(/0x/gi, ' ').trim(), 2), /^[0-9a-f]{1,2}$/i, 16, 'hexadecimal'))],
  binary: ['Binary', (s) => [...enc.encode(s)].map((b) => b.toString(2).padStart(8, '0')).join(' '),
    (s) => utf8(parseBytes(joinBits(s, 8), /^[01]{1,8}$/, 2, 'binary'))],
  decimal: ['Decimal bytes', (s) => [...enc.encode(s)].join(' '), (s) => utf8(parseBytes(s, /^\d{1,3}$/, 10, 'list of byte numbers'))],
  html: ['HTML entities', (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replace(/[^\x00-\x7f]/gu, (c) => `&#${c.codePointAt(0)};`)
    .replace(/&#38;/g, '&amp;').replace(/&#60;/g, '&lt;').replace(/&#62;/g, '&gt;').replace(/&#34;/g, '&quot;'), decodeEntities],
  unicode: ['Unicode escapes (\\u0041)', (s) => [...s].map((c) => (c.codePointAt(0) < 128 ? c
    : [...Array(c.length)].map((_, i) => '\\u' + c.charCodeAt(i).toString(16).padStart(4, '0')).join(''))).join(''),
    (s) => s.replace(/\\u\{([0-9a-f]{1,6})\}|\\u([0-9a-f]{4})/gi, (m, a, b) => {
      const n = parseInt(a || b, 16);
      return n > 0x10ffff ? m : a ? String.fromCodePoint(n) : String.fromCharCode(n);
    })],
  rot13: ['ROT13', rot13, rot13],
};
function rot13(s) { return s.replace(/[a-z]/gi, (c) => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - b + 13) % 26 + b); }); }
function decodeEntities(s) {
  if (typeof document !== 'undefined') return new DOMParser().parseFromString('<!doctype html><textarea>' + s.replace(/</g, '&lt;'), 'text/html').querySelector('textarea').value;
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
  return s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : named[n] ?? m));
}

export function recode(s, from, to) {
  return s ? ENCODINGS[to][1](ENCODINGS[from][2](s)) : '';
}

const MORSE = Object.fromEntries(('A.- B-... C-.-. D-.. E. F..-. G--. H.... I.. J.--- K-.- L.-.. M-- N-. O--- P.--. Q--.- R.-. S... T- U..- V...- W.-- X-..- Y-.-- Z--.. '
  + '0----- 1.---- 2..--- 3...-- 4....- 5..... 6-.... 7--... 8---.. 9----. ').trim().split(' ').map((x) => [x[0], x.slice(1)]));
Object.assign(MORSE, { '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', _: '..--.-', '"': '.-..-.', '@': '.--.-.' });
const UNMORSE = Object.fromEntries(Object.entries(MORSE).map(([a, b]) => [b, a]));
export function toMorse(s) {
  const t = s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().trim();
  const bad = [...t].find((c) => !/\s/.test(c) && !MORSE[c]);
  if (bad) throw new Error(`Morse code has no signal for “${bad}”.`);
  return t.split(/\s+/).filter(Boolean).map((w) => [...w].map((c) => MORSE[c]).join(' ')).join(' / ');
}
export function fromMorse(s) {
  return s.trim().replace(/[·•]/g, '.').replace(/[−–—]/g, '-').split(/\s*[/|\n]\s*/).map((w) => w.split(/\s+/).filter(Boolean).map((c) => {
    if (!UNMORSE[c]) throw new Error(`“${c}” is not a Morse code letter. Put a space between letters and / between words.`);
    return UNMORSE[c];
  }).join('')).join(' ');
}

export function countText(s) {
  return { words: (s.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length, characters: [...s].length, lines: s ? s.split('\n').length : 0 };
}
