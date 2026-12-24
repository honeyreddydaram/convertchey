import { h, field, notes } from '../ui.js';
import { pairTool } from './units.js';
import { parseNumber, pretty } from '../lib/numbers.js';

const URL_RATES = 'https://api.frankfurter.dev/v1/latest?base=EUR';
const KEY = 'converter-rates';
const nameOf = (() => { try { const d = new Intl.DisplayNames(['en'], { type: 'currency' }); return (c) => d.of(c); } catch { return (c) => c; } })();
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const valid = (d) => d && d.rates && typeof d.rates === 'object' && /^\d{4}-\d\d-\d\d$/.test(d.date) && Object.entries(d.rates).every(([k, v]) => /^[A-Z]{3}$/.test(k) && v > 0);

async function load() {
  const old = saved();
  if (valid(old) && Date.now() - old.at < 6 * 36e5) return old;
  try {
    const r = await fetch(URL_RATES, { signal: AbortSignal.timeout(12000), referrerPolicy: 'no-referrer', credentials: 'omit' });
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    if (!valid(d)) throw new Error('unexpected answer');
    const now = { date: d.date, rates: { ...d.rates, EUR: 1 }, at: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* storage is off */ }
    return now;
  } catch (e) { return valid(old) ? { ...old, stale: true } : null; }
}

export default function (root, tool, params) {
  let gone = false;
  const place = h('div', {}, h('p', { class: 'status' }, 'Getting today’s rates…'));
  const own = h('div');
  root.append(place, h('details', { class: 'own' }, h('summary', {}, 'Use your own rate'), own), notes(
    'Rates come from the European Central Bank through frankfurter.dev. They are updated once each working day.',
    'Banks and card companies add their own fees, so what you pay will differ a little.',
    'Opening this page asks frankfurter.dev for the rates. The amounts you type are not sent.'));

  const rate = h('input', { type: 'text', inputmode: 'decimal', value: '1.25', autocomplete: 'off' }), amount = h('input', { type: 'text', inputmode: 'decimal', value: params.get('v') || '100', autocomplete: 'off' });
  const ans = h('output', { class: 'answer', for: '' });
  const calc = () => { const x = parseNumber(amount.value) * parseNumber(rate.value); ans.textContent = Number.isFinite(x) ? `= ${pretty(+x.toFixed(2), 14)}` : 'Enter two numbers.'; };
  rate.addEventListener('input', calc); amount.addEventListener('input', calc);
  own.append(h('div', { class: 'row' }, field('Amount', amount), field('Rate (how much 1 is worth)', rate), ans)); calc();

  load().then((d) => {
    if (gone) return;
    if (!d) {
      place.replaceChildren(h('p', { class: 'status bad', role: 'status' }, 'The rates could not be loaded. Check your internet connection and open this page again, or use your own rate below.'));
      root.querySelector('.own').open = true; return;
    }
    const codes = Object.keys(d.rates).sort();
    const want = (k, other) => (codes.includes(params.get(k)) ? params.get(k) : other);
    place.replaceChildren();
    pairTool(place, {
      units: codes.map((c) => [c, `${nameOf(c)} (${c})`]), from: want('from', 'USD'), to: want('to', 'EUR'), value: params.get('v') || 100, rows: true, digits: 6,
      check: (x) => (x < 0 ? 'Enter an amount above zero.' : ''),
      convert: (x, a, b) => (a === b ? x : +(x / d.rates[a] * d.rates[b]).toPrecision(6)),
      formula: (a, b) => `1 ${a} = ${pretty(d.rates[b] / d.rates[a], 5)} ${b}. ${d.stale ? 'You seem to be offline. These are the last saved rates, from' : 'Rates from'} ${new Date(d.date + 'T12:00').toLocaleDateString(undefined, { dateStyle: 'long' })}.`,
    });
  });
  return () => { gone = true; };
}
