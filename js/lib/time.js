// Dates and time zones, using the time zone rules built into the browser.

const fmt = {};
export function wallTime(ms, zone) {
  fmt[zone] ??= new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', era: 'short' });
  const p = Object.fromEntries(fmt[zone].formatToParts(ms).map((x) => [x.type, x.value]));
  const d = new Date(0);
  d.setUTCFullYear(p.era === 'BC' ? 1 - p.year : +p.year, p.month - 1, +p.day);
  d.setUTCHours(+p.hour, +p.minute, +p.second);
  return d.getTime();
}
export const offsetMinutes = (ms, zone) => Math.round((wallTime(ms, zone) - Math.floor(ms / 1000) * 1000) / 60000);

// "2026-03-08T02:30" in a zone -> the real moment. A time skipped by a clock change moves forward.
export function zonedToUtc(local, zone) {
  const m = local.match(/^(\d{4,6})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/);
  if (!m) return NaN;
  const d = new Date(0);
  d.setUTCFullYear(+m[1], m[2] - 1, +m[3]);
  d.setUTCHours(+m[4], +m[5], +(m[6] || 0));
  const want = d.getTime();
  const before = want - offsetMinutes(want - 864e5, zone) * 60000, after = want - offsetMinutes(want + 864e5, zone) * 60000;
  if (wallTime(before, zone) === want) return before;
  return wallTime(after, zone) === want ? after : before;
}

export function toLocalInput(ms, zone) { return new Date(wallTime(ms, zone)).toISOString().slice(0, 16); }
export function offsetLabel(min) {
  const a = Math.abs(min);
  return `UTC${min < 0 ? '−' : '+'}${Math.floor(a / 60)}${a % 60 ? ':' + String(a % 60).padStart(2, '0') : ''}`;
}

export function parseTimestamp(text) {
  const t = text.trim();
  if (/^-?\d+(\.\d+)?$/.test(t)) {
    const n = Number(t), a = Math.abs(n);
    const [ms, unit] = a >= 1e17 ? [n / 1e6, 'nanoseconds'] : a >= 1e14 ? [n / 1000, 'microseconds'] : a >= 1e11 ? [n, 'milliseconds'] : [n * 1000, 'seconds'];
    if (Math.abs(ms) > 8.64e15) throw new Error('That timestamp is too large.');
    return { ms, unit };
  }
  const ms = Date.parse(t);
  if (Number.isNaN(ms)) throw new Error('Enter a timestamp such as 1767225600, or a date such as 2026-01-01 09:00.');
  return { ms, unit: 'date' };
}

const day = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const addMonths = (ms, n) => {
  const d = new Date(ms), t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return t.setUTCDate(Math.min(d.getUTCDate(), last));
};
export function dateDiff(from, to) {
  let a = day(from), b = day(to);
  if (Number.isNaN(a) || Number.isNaN(b)) throw new Error('Choose two dates.');
  const sign = b < a ? -1 : 1;
  if (sign < 0) [a, b] = [b, a];
  const total = Math.round((b - a) / 864e5);
  let months = 0;
  const A = new Date(a), B = new Date(b);
  months = (B.getUTCFullYear() - A.getUTCFullYear()) * 12 + B.getUTCMonth() - A.getUTCMonth();
  if (B.getUTCDate() < A.getUTCDate()) months--;
  const days = Math.round((b - addMonths(a, months)) / 864e5);
  let work = Math.floor(total / 7) * 5;
  for (let i = 0; i < total % 7; i++) if (![0, 6].includes((A.getUTCDay() + i) % 7)) work++;
  return { sign, total, years: Math.floor(months / 12), months: months % 12, days, weeks: Math.floor(total / 7), weekdays: work };
}
export function addToDate(date, n, unit) {
  const a = day(date);
  const ms = unit === 'days' ? a + n * 864e5 : unit === 'weeks' ? a + n * 7 * 864e5 : addMonths(a, n * (unit === 'years' ? 12 : 1));
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) throw new Error('Enter a smaller number.');
  return new Date(ms).toISOString().slice(0, 10);
}
