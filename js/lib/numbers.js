// Reading and writing numbers.

// Accepts 1,500  1.5  3,5  1e3  1/2  5 1/2  -4. Returns NaN for anything else.
export function parseNumber(text) {
  let t = String(text).trim().replace(/\u2212/g, '-').replace(/[\u00a0\u202f_]/g, ' ');
  if (!t) return NaN;
  const frac = t.match(/^(-?)(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (frac) {
    const v = (+(frac[2] || 0) + frac[3] / frac[4]) * (frac[1] ? -1 : 1);
    return Number.isFinite(v) ? v : NaN;
  }
  if (/^-?\d{1,3}( \d{3})+([.,]\d+)?$/.test(t)) t = t.replace(/ /g, '');
  const digitGroups = /^-?\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?$/;           // 1,500  and  1,00,000
  if (digitGroups.test(t) && !/^-?0,/.test(t)) t = t.replace(/,/g, '');
  else if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); // 1.500,75
  else if (/^-?\d*,\d+$/.test(t)) t = t.replace(',', '.');              // 3,5
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) ? Number(t) : NaN;
}

const tidy = (s) => s.replace(/(\.\d*?)0+(?=e|$)/, '$1').replace(/\.(?=e|$)/, '');

export function plain(x, digits = 10) {
  if (!Number.isFinite(x)) return '';
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1e15 || a < 1e-6) return tidy(x.toExponential(Math.min(digits, 8) - 1)).replace('e+', 'e');
  return tidy(Number(x.toPrecision(digits)).toFixed(Math.max(0, Math.min(20, digits - 1 - Math.floor(Math.log10(a))))));
}

export function pretty(x, digits = 7) {
  const p = plain(x, digits);
  if (p.includes('e')) {
    const [m, e] = p.split('e');
    const sup = [...e].map((c) => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[c])).join('');
    return `${m} × 10${sup}`;
  }
  const [i, d] = p.split('.');
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? '.' + d : '');
}

export function convertBase(text, from, to) {
  let t = text.trim().replace(/[\s_]/g, '').toLowerCase();
  const neg = t.startsWith('-');
  if (neg) t = t.slice(1);
  const prefix = { 16: '0x', 2: '0b', 8: '0o' }[from];
  if (prefix && t.startsWith(prefix)) t = t.slice(2);
  if (!t) return '';
  let n = 0n;
  for (const c of t) {
    const d = '0123456789abcdefghijklmnopqrstuvwxyz'.indexOf(c);
    if (d < 0 || d >= from) throw new Error(`“${c}” is not a digit in base ${from}.`);
    n = n * BigInt(from) + BigInt(d);
  }
  return (neg && n ? '-' : '') + n.toString(to).toUpperCase();
}

const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
export function toRoman(n) {
  if (!Number.isInteger(n) || n < 1 || n > 3999) throw new Error('Roman numerals cover whole numbers from 1 to 3,999.');
  let s = '';
  for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; }
  return s;
}
export function fromRoman(text) {
  const s = text.trim().toUpperCase();
  let n = 0, i = 0;
  for (const [v, r] of ROMAN) while (s.startsWith(r, i)) { n += v; i += r.length; }
  if (!s || i < s.length || n > 3999 || toRoman(n) !== s) throw new Error(`“${text.trim()}” is not a valid Roman numeral.`);
  return n;
}

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const under1000 = (n) => [
  n >= 100 && `${ONES[Math.floor(n / 100)]} hundred`,
  (n % 100 || n === 0) && (n % 100 < 20 ? ONES[n % 100] : TENS[Math.floor(n % 100 / 10)] + (n % 10 ? '-' + ONES[n % 10] : '')),
].filter(Boolean).join(' and ');

const WESTERN = [[10n ** 15n, 'quadrillion'], [10n ** 12n, 'trillion'], [10n ** 9n, 'billion'], [10n ** 6n, 'million'], [1000n, 'thousand']];
const INDIAN = [[10n ** 7n, 'crore'], [10n ** 5n, 'lakh'], [1000n, 'thousand']];

export function toWords(text, system = 'western') {
  const t = text.trim().replace(/,/g, '');
  const m = t.match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (!m) throw new Error('Enter a number using digits, for example 1,250.75.');
  const say = (n) => {
    if (n < 1000n) return under1000(Number(n));
    for (const [v, name] of system === 'indian' ? INDIAN : WESTERN) {
      if (n >= v) {
        const rest = n % v;
        return `${say(n / v)} ${name}${rest ? (rest < 100n ? ' and ' : ' ') + say(rest) : ''}`;
      }
    }
  };
  const n = BigInt(m[2]);
  if (n >= 10n ** 18n) throw new Error('That number is too long. Use up to 18 digits.');
  return (m[1] ? 'minus ' : '') + say(n) + (m[3] ? ' point ' + [...m[3]].map((d) => ONES[d]).join(' ') : '');
}
