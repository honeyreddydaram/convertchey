import { h, field, select, status, copyButton, notes } from '../ui.js';
import { zonedToUtc, toLocalInput, offsetMinutes, offsetLabel, parseTimestamp, dateDiff, addToDate, wallTime } from '../lib/time.js';

const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const ZONES = [...new Set(['UTC', HERE, ...(Intl.supportedValuesOf?.('timeZone') ?? ['Europe/London', 'Europe/Paris', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney'])])];
const FIX = { 'Asia/Calcutta': 'Kolkata, India', 'Asia/Kolkata': 'Kolkata, India', 'Asia/Saigon': 'Ho Chi Minh City', 'Asia/Katmandu': 'Kathmandu', 'Asia/Rangoon': 'Yangon', 'Europe/Kiev': 'Kyiv' };
const city = (z) => FIX[z] || z.split('/').slice(1).reverse().join(', ').replace(/_/g, ' ') || z;
const when = (ms, z) => new Intl.DateTimeFormat(undefined, { timeZone: z, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(ms);
const zoneList = () => {
  const now = Date.now();
  return ZONES.map((z) => [z, offsetMinutes(now, z)]).sort((a, b) => city(a[0]).localeCompare(city(b[0]))).map(([z, o]) => [z, `${city(z)} (${offsetLabel(o)})`]);
};
const two = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };

export default function (root) {
  const KEY = 'converter-zones', list = zoneList(), st = status();
  const same = (z) => ZONES.find((x) => x === z) || (z === 'Asia/Kolkata' && ZONES.find((x) => x === 'Asia/Calcutta'));
  let shown = ['America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo'].map(same).filter((z) => z && z !== HERE);
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(s)) shown = s.filter((z) => ZONES.includes(z)); } catch { /* first visit */ }
  const time = h('input', { type: 'datetime-local', value: toLocalInput(Date.now(), HERE), oninput: () => go() });
  const zone = select(list, HERE, () => go());
  const more = select([['', 'Choose a city'], ...list], '');
  const body = h('tbody');
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(shown)); } catch { /* storage is off */ } };
  function go() {
    const ms = zonedToUtc(time.value, zone.value);
    if (Number.isNaN(ms)) { st.set('Choose a date and a time.', true); return; }
    st.set('');
    const base = Math.floor(wallTime(ms, zone.value) / 864e5);
    body.replaceChildren(...[zone.value, ...shown.filter((z) => z !== zone.value)].map((z, i) => {
      const day = Math.floor(wallTime(ms, z) / 864e5) - base;
      return h('tr', { class: i ? '' : 'on' }, h('th', { scope: 'row' }, city(z)), h('td', {}, when(ms, z), day ? h('strong', {}, day > 0 ? ' next day' : ' day before') : ''), h('td', { style: 'white-space:nowrap' }, offsetLabel(offsetMinutes(ms, z))),
        h('td', {}, i ? h('button', { type: 'button', class: 'btn small', 'aria-label': `Remove ${city(z)}`, onclick: () => { shown = shown.filter((x) => x !== z); store(); go(); st.set(`${city(z)} removed.`); more.focus(); } }, 'Remove') : ''));
    }));
  }
  more.addEventListener('change', () => { /* added with the button, so arrow keys are safe */ });
  root.append(h('div', { class: 'row lead' }, field('Date and time', time), field('In this place', zone), h('button', { type: 'button', class: 'btn', onclick: () => { time.value = toLocalInput(Date.now(), zone.value); go(); } }, 'Now')),
    h('div', { class: 'scroll' }, h('table', {}, h('caption', {}, 'The same moment elsewhere'), h('thead', { class: 'sr' }, h('tr', {}, ['Place', 'Local time', 'Offset', 'Remove'].map((t) => h('th', { scope: 'col' }, t)))), body)),
    h('div', { class: 'row lead' }, field('Add a place', more), h('button', { type: 'button', class: 'btn', onclick: () => { const z = more.value; if (!z) { st.set('Choose a city first.', true); return; } if (!shown.includes(z)) shown.push(z); store(); go(); st.set(`${city(z)} added.`); more.value = ''; } }, 'Add')), st.el,
    notes('Summer and winter clock changes are worked out for the date you choose.', 'Your list of places is remembered on this device.'));
  go();
}

export function timestamp(root) {
  const st = status(), body = h('tbody');
  const text = h('input', { type: 'text', value: String(Math.floor(Date.now() / 1000)), autocomplete: 'off', oninput: () => go() });
  const zone = select(zoneList(), HERE, () => go());
  function go() {
    let t;
    try { t = parseTimestamp(text.value); new Date(t.ms).toISOString(); } catch (e) { st.set(e.message, true); body.replaceChildren(); return; }
    st.set(t.unit === 'date' ? 'Read as a date in this device’s time zone, unless it names another.' : `Read as ${t.unit} since 1 January 1970.`);
    const s = Math.floor(t.ms / 1000);
    body.replaceChildren(...[['Date', new Intl.DateTimeFormat(undefined, { timeZone: zone.value, dateStyle: 'full', timeStyle: 'long' }).format(t.ms)], ['ISO 8601 (UTC)', new Date(t.ms).toISOString()], ['Web (RFC 7231)', new Date(t.ms).toUTCString()], ['Unix seconds', String(s)], ['Unix milliseconds', String(Math.round(t.ms))]]
      .map(([n, v]) => h('tr', {}, h('th', { scope: 'row' }, n), h('td', {}, v), h('td', {}, copyButton(() => v, 'Copy', `Copy ${n}`)))));
  }
  root.append(h('div', { class: 'row lead' }, field('Timestamp or date', text, 'For example 1767225600 or 2026-01-01 09:00'), field('Show in', zone), h('button', { type: 'button', class: 'btn', onclick: () => { text.value = String(Math.floor(Date.now() / 1000)); go(); } }, 'Now')), st.el,
    h('div', { class: 'scroll' }, h('table', {}, h('caption', {}, 'The same moment written other ways'), h('thead', { class: 'sr' }, h('tr', {}, ['Format', 'Value', 'Copy'].map((t) => h('th', { scope: 'col' }, t)))), body)));
  go();
}

export function dates(root) {
  const n = (x, w) => `${x.toLocaleString('en')} ${w}${x === 1 ? '' : 's'}`;
  const a = h('input', { type: 'date', value: today(), oninput: () => diff() }), b = h('input', { type: 'date', value: `${new Date().getFullYear() + 1}-01-01`, oninput: () => diff() });
  const out = h('p', { class: 'answer', role: 'status' }), more = h('p');
  const c = h('input', { type: 'date', value: today(), oninput: () => add() }), k = h('input', { type: 'number', step: 1, value: '30', oninput: () => add() }), u = select([['days', 'days'], ['weeks', 'weeks'], ['months', 'months'], ['years', 'years']], 'days', () => add());
  const out2 = h('p', { class: 'answer', role: 'status' });
  function diff() {
    try {
      const d = dateDiff(a.value, b.value);
      out.textContent = n(d.total, 'day');
      const parts = [d.years && n(d.years, 'year'), d.months && n(d.months, 'month'), d.days && n(d.days, 'day')].filter(Boolean).join(', ');
      more.textContent = d.total ? `${parts}. ${n(d.weeks, 'full week')}${d.total % 7 ? ' and ' + n(d.total % 7, 'day') : ''}. ${n(d.weekdays, 'weekday')} (Monday to Friday, counting the earlier date and not the later one).${d.sign < 0 ? ' The second date is before the first.' : ''}` : 'Both dates are the same.';
    } catch (e) { out.textContent = e.message; more.textContent = ''; }
  }
  function add() {
    try {
      if (!c.value || !k.value || !Number.isInteger(+k.value)) throw new Error('Choose a date and a whole number.');
      const [y, m, d] = addToDate(c.value, +k.value, u.value).match(/^([+-]?\d+)-(\d\d)-(\d\d)/).slice(1).map(Number);
      out2.textContent = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(0).setUTCFullYear(y, m - 1, d));
    } catch (e) { out2.textContent = e.message; }
  }
  root.append(h('h2', {}, 'Between two dates'), h('div', { class: 'row lead' }, field('From', a), field('To', b)), out, more,
    h('h2', {}, 'Add to a date'), h('div', { class: 'row lead' }, field('Start date', c), field('Add', k, 'Use a minus sign to go back'), field('Unit', u)), out2);
  diff(); add();
}
