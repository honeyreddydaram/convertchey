import { TOOLS } from './registry.js';
import { UNITS, findPair, convertUnit } from './lib/units.js';
import { parseNumber, pretty } from './lib/numbers.js';

const CURRENCY = 'USD EUR GBP INR JPY AUD CAD CHF CNY NZD SGD HKD KRW SEK NOK DKK PLN CZK HUF RON TRY ZAR BRL MXN IDR MYR PHP THB ILS ISK'.split(' ');
const MONEY_WORDS = { $: 'USD', '€': 'EUR', '£': 'GBP', '₹': 'INR', '¥': 'JPY', dollar: 'USD', dollars: 'USD', euro: 'EUR', euros: 'EUR', rupee: 'INR', rupees: 'INR', yen: 'JPY', yuan: 'CNY' };
const money = (t) => (CURRENCY.includes(t.toUpperCase()) ? t.toUpperCase() : MONEY_WORDS[t.toLowerCase()]);
export const link = (id, params = {}) => {
  const q = new URLSearchParams(params).toString();
  return `#/${id}${q ? '?' + q : ''}`;
};

// "5 km to miles" -> a ready answer. Returns null when the text is not a conversion.
export function quickAnswer(q) {
  const m = q.trim().match(/^([$€£₹¥])?\s*([-−]?[\d.,]+(?:\s+\d+\/\d+|\/\d+|e[+-]?\d+)?)?\s*(.*?)\s+(?:to|in|into|as|=|->|→)\s+(.+?)\s*\??$/i);
  if (!m) return null;
  const n = m[2] ? parseNumber(m[2]) : 1;
  if (Number.isNaN(n)) return null;
  const a = m[1] || m[3], b = m[4];
  if (!a) return null;
  const pair = !m[1] && findPair(a, b);
  if (pair) {
    const out = convertUnit(pair.cat, n, pair.from, pair.to);
    if (!Number.isFinite(out)) return null;
    return { id: pair.cat, left: `${pretty(n)} ${pair.from}`, right: `${pretty(out)} ${pair.to}`, title: UNITS[pair.cat].title, href: link(pair.cat, { v: m[2] || '1', from: pair.from, to: pair.to }) };
  }
  const c = money(a), d = money(b);
  return c && d ? { id: 'currency', left: `${pretty(n)} ${c}`, right: d, money: true, title: 'Currency', href: link('currency', { v: m[2] || '1', from: c, to: d }) } : null;
}

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const index = TOOLS.map((tool) => ({
  tool,
  title: norm(tool.title).split(/[^\p{L}\p{N}]+/u),
  other: norm([tool.desc, tool.words, tool.id, ...(tool.from || []), ...(tool.to || [])].join(' ')).split(/[^\p{L}\p{N}]+/u),
}));
const FILLER = /^(to|a|an|the|convert|converter|conversion|change|into|in|from|file|files|for|my|online|free)$/;

export function search(q) {
  const m = norm(q).trim().match(/^(?:convert\s+)?\.?(\w+)\s+(?:to|into|2)\s+\.?(\w+)$/);
  const hits = [];
  if (m) {
    for (const tool of TOOLS) {
      if (tool.from?.includes(m[1]) && tool.to?.includes(m[2])) {
        hits.push({ tool, label: `${m[1].toUpperCase()} to ${m[2].toUpperCase()}`, href: link(tool.id, { from: m[1], to: m[2] }) });
      }
    }
  }
  const words = norm(q).split(/[^\p{L}\p{N}]+/u).filter((w) => w && !FILLER.test(w) && !/^\d+$/.test(w));
  if (words.length) {
    const scored = index.map(({ tool, title, other }) => {
      let s = 0;
      for (const w of words) {
        const x = title.includes(w) ? 6 : title.some((t) => t.startsWith(w)) ? 4 : other.includes(w) ? 3 : w.length > 1 && other.some((t) => t.startsWith(w)) ? 1 : 0;
        if (!x) return [0];
        s += x;
      }
      return [s, tool];
    }).filter((x) => x[0]).sort((a, b) => b[0] - a[0]);
    for (const [, tool] of scored) if (!hits.some((h) => h.tool === tool)) hits.push({ tool, label: tool.title, href: link(tool.id) });
  }
  return hits;
}
