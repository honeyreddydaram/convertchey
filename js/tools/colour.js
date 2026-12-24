import { h, field, status, copyButton, notes, sayLater } from '../ui.js';
import { parseColor, allFormats, toHex, contrast } from '../lib/color.js';

const names = (() => {
  const cx = document.createElement('canvas').getContext('2d');
  return (n) => { cx.fillStyle = '#010203'; cx.fillStyle = n; const a = cx.fillStyle; cx.fillStyle = '#030201'; cx.fillStyle = n; return a === cx.fillStyle ? a : null; };
})();

export default function (root) {
  const st = status();
  const text = h('input', { type: 'text', value: '#d4351c', autocomplete: 'off', spellcheck: 'false', oninput: () => go(text.value) });
  const pick = h('input', { type: 'color', value: '#d4351c', oninput: () => { text.value = pick.value; go(pick.value); } });
  const swatch = h('div', { class: 'swatch' }, h('span', { style: 'color:#fff' }, 'White text'), h('span', { style: 'color:#000' }, 'Black text'));
  const body = h('tbody'), verdict = h('div');
  function go(v) {
    let c;
    try { c = parseColor(v, names); st.set(''); text.removeAttribute('aria-invalid'); } catch (e) { st.set(e.message, true); text.setAttribute('aria-invalid', 'true'); return; }
    pick.value = toHex({ ...c, a: 1 });
    swatch.style.backgroundColor = pick.value;
    body.replaceChildren(...allFormats(c).map(([n, s]) => h('tr', {}, h('th', { scope: 'row' }, n), h('td', {}, h('code', {}, s)), h('td', {}, copyButton(() => s, 'Copy', `Copy ${n}`)))));
    verdict.replaceChildren(...[['White', { r: 1, g: 1, b: 1 }], ['Black', { r: 0, g: 0, b: 0 }]].map(([n, o]) => {
      const k = contrast(c, o);
      return h('p', {}, `${n} text on this colour: ${(Math.floor(k * 100) / 100).toFixed(2)} to 1. `, k >= 7 ? 'Easy to read (passes AAA).' : k >= 4.5 ? 'Readable (passes AA).' : k >= 3 ? 'Only for large text.' : 'Too hard to read.');
    }));
    sayLater(allFormats(c)[1][1]);
  }
  root.append(h('div', { class: 'row lead' }, field('Colour code or name', text), field('Pick a colour', pick)), st.el, swatch,
    h('div', { class: 'scroll' }, h('table', {}, h('caption', {}, 'The same colour in every format'), h('thead', { class: 'sr' }, h('tr', {}, ['Format', 'Code', 'Copy'].map((t) => h('th', { scope: 'col' }, t)))), body)),
    h('h2', {}, 'Contrast'), verdict,
    notes('CMYK here is a plain calculation. Printers use colour profiles, so ask your print shop for exact values.', 'See-through colours are checked as if they were solid.'));
  go(text.value);
}
