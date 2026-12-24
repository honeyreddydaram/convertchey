import { UNITS, convertUnit } from '../lib/units.js';
import { parseNumber, plain, pretty } from '../lib/numbers.js';
import { h, field, select, status, sayLater, copyButton, copy, notes } from '../ui.js';

/* Two number boxes, both editable. Shared with cooking and currency.
   cfg: { units:[[id,name]], from, to, value, convert(x,a,b), rows:bool, formula(a,b) -> text } */
export function pairTool(root, cfg) {
  const st = status();
  let last = 'a';
  const box = (v) => h('input', { type: 'text', inputmode: 'decimal', class: 'num', autocomplete: 'off', value: v });
  const a = box(cfg.value), b = box('');
  const from = select(cfg.units, cfg.from, () => go()), to = select(cfg.units, cfg.to, () => go());
  a.addEventListener('input', () => go('a')); b.addEventListener('input', () => go('b'));
  const formula = h('p', { class: 'formula' });
  const body = h('tbody');
  function go(side = last) {
    last = side;
    const [src, dst, f, t] = side === 'a' ? [a, b, from.value, to.value] : [b, a, to.value, from.value];
    const x = parseNumber(src.value);
    let msg = '';
    if (src.value.trim() && Number.isNaN(x)) msg = 'Enter a number, such as 12.5 or 1 1/2.';
    else if (cfg.check) msg = cfg.check(x, f) || '';
    const y = msg || Number.isNaN(x) ? NaN : cfg.convert(x, f, t);
    if (!msg && !Number.isNaN(x) && !Number.isFinite(y)) msg = 'There is no answer for that number.';
    dst.value = plain(y);
    for (const i of [a, b]) i.toggleAttribute('aria-invalid', false);
    if (msg) src.setAttribute('aria-invalid', 'true');
    st.set(msg, true);
    formula.textContent = cfg.formula?.(from.value, to.value) ?? '';
    if (cfg.rows) {
      const val = parseNumber(a.value);
      body.replaceChildren(...cfg.units.filter(([id]) => id !== from.value).map(([id, name]) => {
        const v = cfg.convert(val, from.value, id), ok = Number.isFinite(v);
        return h('tr', { class: id === to.value ? 'on' : '' }, h('th', { scope: 'row' }, name), h('td', {}, ok ? pretty(v, cfg.digits) : '–', ' ', cfg.short === false ? '' : id),
          h('td', {}, h('button', { type: 'button', class: 'btn small', disabled: !ok, 'aria-label': `Copy the value in ${name}`, onclick: () => copy(plain(v)) }, 'Copy')));
      }));
      cap.textContent = Number.isFinite(val) ? `${pretty(val)} ${from.value} in every other unit` : 'In every other unit';
    }
    if (Number.isFinite(y)) sayLater(`${src.value} ${f} is ${pretty(y)} ${t}`);
  }
  const cap = h('caption');
  const lab = (t, input, sel, id) => h('section', { class: 'side', 'aria-label': t }, field('Amount', input), field('Unit', sel), copyButton(() => input.value, 'Copy', `Copy the ${id} amount`));
  root.append(h('div', { class: 'pair' }, lab('From', a, from, 'first'),
    h('button', { type: 'button', class: 'btn swap', onclick: () => { const x = from.value; from.value = to.value; to.value = x; go('a'); } }, 'Swap'),
    lab('To', b, to, 'second')), formula, st.el);
  if (cfg.rows) root.append(h('div', { class: 'scroll' }, h('table', {}, cap, h('thead', { class: 'sr' }, h('tr', {}, ['Unit', 'Value', 'Copy'].map((t) => h('th', { scope: 'col' }, t)))), body)));
  go();
  return { go, a, b, from, to };
}

export default function (root, tool, params) {
  const c = UNITS[tool.id], id = tool.id;
  const list = c.units.map((u) => [u.id, u.name.toLowerCase() === u.id.toLowerCase() ? u.name : `${u.name} (${u.id})`]);
  const formula = (a, b) => {
    const temp = { '°C°F': '°F = °C × 9/5 + 32', '°F°C': '°C = (°F − 32) × 5/9', '°CK': 'K = °C + 273.15', 'K°C': '°C = K − 273.15' }[a + b];
    if (id === 'temperature') return temp ?? '';
    const x = c.units.find((u) => u.id === a), y = c.units.find((u) => u.id === b);
    if (!x.factor || !y.factor) return a === b ? '' : `Lower ${x.factor ? b : a} means better fuel economy, so doubling one halves the other.`;
    return `1 ${a} = ${pretty(x.factor / y.factor, 8)} ${b}`;
  };
  pairTool(root, {
    units: list, from: params.get('from') || c.pair[0], to: params.get('to') || c.pair[1], value: params.get('v') || c.value, rows: true, formula,
    convert: (x, a, b) => convertUnit(id, x, a, b),
    check: (x, u) => (!c.negative && x < 0 ? 'This measurement can’t be below zero.' : id === 'temperature' && convertUnit(id, x, u, 'K') < -1e-9 ? 'That is colder than absolute zero (−273.15 °C).' : ''),
  });
  const extra = {
    data: 'Phone and drive makers count 1 GB as 1000 MB. Windows counts in 1024s but still writes “GB”, so a 500 GB drive shows as about 465.',
    volume: 'US and UK pints, gallons and fluid ounces are different sizes. Check which one your source means.',
    duration: 'Months and years use the average length: 30.44 and 365.24 days.',
    energy: 'The “calories” on food labels are kilocalories (kcal).',
    datarate: 'Internet plans are sold in megabits (Mbps). Downloads usually show megabytes (MB/s), which are 8 times bigger.',
  }[id];
  root.append(notes('Type in either box. Fractions such as 5 1/2 work too.', ...(extra ? [extra] : [])));
}

// Grams in one US cup (236.6 mL), rounded from common baking charts.
const FOOD = [['Water', 237], ['Milk', 244], ['Plain (all-purpose) flour', 120], ['Bread flour', 125], ['Wholemeal flour', 120], ['White sugar', 200], ['Brown sugar, packed', 215], ['Icing (powdered) sugar', 115], ['Butter', 227], ['Vegetable oil', 218], ['Honey', 340], ['Cocoa powder', 85], ['Rolled oats', 90], ['Rice, uncooked', 190], ['Yogurt', 245], ['Ground almonds', 96], ['Table salt', 290]];
const SPOON = { cup: 1, tbsp: 16, tsp: 48, mL: 236.5882365 };
export function cooking(root) {
  let per = FOOD[2][1];
  const grams = (x, u) => (u in SPOON ? x / SPOON[u] * per : u === 'oz' ? x * 28.349523125 : u === 'lb' ? x * 453.59237 : u === 'kg' ? x * 1000 : x);
  const food = select(FOOD.map(([n, g]) => [g + '|' + n, n]), '120|Plain (all-purpose) flour', () => { per = +food.value.split('|')[0]; t.go('a'); });
  root.append(h('div', { class: 'row lead' }, field('Ingredient', food)));
  const t = pairTool(root, {
    units: [['cup', 'US cups'], ['tbsp', 'Tablespoons'], ['tsp', 'Teaspoons'], ['mL', 'Millilitres'], ['g', 'Grams'], ['kg', 'Kilograms'], ['oz', 'Ounces (weight)'], ['lb', 'Pounds']],
    from: 'cup', to: 'g', value: 1, rows: true, digits: 3, check: (x) => (x < 0 ? 'Enter a number above zero.' : ''),
    convert: (x, a, b) => (a === b ? x : grams(x, a) / grams(1, b)),
    formula: () => `1 US cup of ${food.selectedOptions[0].textContent.toLowerCase()} is about ${per} g`,
  });
  root.append(notes('These are typical weights. How tightly a cup is packed can change the result by 10% or more, so a kitchen scale is always better.', 'A US cup is 237 mL. A metric cup, used in Australia and elsewhere, is 250 mL.'));
}
