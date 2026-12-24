// Type a size and see it next to a person, drawn to scale.
import { h, field, select, notes, status, sayLater, save, toast, message, newId } from '../ui.js';
import { UNIT, parseSize, sizeText, otherSystem, describe, PERSON, HAND, FINGER, THINGS, nearest, niceStep } from '../lib/scene.js';

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FONT = "Barlow,'Segoe UI',Arial,sans-serif";

export default function size(root, tool, params) {
  const st = status(), input = (value, placeholder) => h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', class: 'num', value, placeholder, oninput: () => draw() });
  const tall = input(params.get('h') ?? '250', ''), wide = input(params.get('w') ?? '', 'Optional');
  const box = (value) => h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value, oninput: () => draw() }), cm = box('170'), feet = box('5'), inches = box('7');
  const way = select([['cm', 'Centimetres'], ['ft', 'Feet and inches']], 'cm', () => { // carry the height over to the other boxes
    let P = 1.7; try { P = body(way.value === 'cm' ? 'ft' : 'cm'); } catch { /* start again from the usual height */ }
    const n = Math.round(P / 0.0254); if (way.value === 'ft') { feet.value = Math.floor(n / 12); inches.value = n % 12; } else cm.value = Math.round(P * 100);
    show(); draw();
  });
  const cmField = field('Centimetres', cm), feetField = field('Feet', feet), inchField = field('Inches', inches), show = () => { cmField.hidden = way.value !== 'cm'; feetField.hidden = inchField.hidden = way.value !== 'ft'; };
  const unit = select(Object.entries(UNIT).map(([k, v]) => [k, v[0]]), params.get('unit') ?? 'cm', () => draw());
  const other = select([['auto', 'Something of a similar size'], ['none', 'Only the person'], ...Object.entries(THINGS).map(([k, t]) => [k, t.name])], 'auto', () => draw());
  const stage = h('div', { class: 'sizes' }), words = h('p', { class: 'answer' }), also = h('p', { class: 'formula' }), id = newId();
  const saveBtn = h('button', { type: 'button', class: 'btn', onclick: picture }, 'Save as a picture');
  let svg = '', dims = [0, 0];

  function read(el, name) {
    el.removeAttribute('aria-invalid'); if (!el.value.trim()) return 0;
    const v = parseSize(el.value, unit.value), bad = !(v > 0) ? `${name}: write a size such as 180, 1.8 m or 5 ft 11 in.` : v < 0.0001 || v > 1e5 ? `${name}: choose a size from 0.1 mm to 100 km.` : '';
    if (bad) { el.setAttribute('aria-invalid', 'true'); throw new Error(bad); } return v;
  }
  function body(w) { // the person's height in metres
    const used = w === 'cm' ? [cm] : [feet, inches]; for (const e of [cm, feet, inches]) e.removeAttribute('aria-invalid');
    const v = w === 'cm' ? parseSize(cm.value, 'cm') : parseSize(feet.value, 'ft') + (inches.value.trim() ? parseSize(inches.value, 'in') : 0);
    if (!(v >= 0.3 && v <= 2.8)) { used.forEach((e) => e.setAttribute('aria-invalid', 'true')); throw new Error(w === 'cm' ? 'Person’s height: choose something from 30 to 280 centimetres.' : 'Person’s height: choose something from 1 to 9 feet.'); }
    return v;
  }
  function draw() {
    let H, W, P;
    try { H = read(tall, 'Height'); W = read(wide, 'Width'); P = body(way.value); if (!H && !W) throw new Error('Write a height, a width, or both.'); } catch (e) { st.set(message(e), true); stage.replaceChildren(); words.textContent = also.textContent = ''; saveBtn.disabled = true; svg = ''; return; }
    st.set(''); saveBtn.disabled = false; const big = Math.max(H, W), u = unit.value, label = W && H ? `${sizeText(W, u).replace(u === 'ft' ? /$^/ : ` ${u}`, '')} × ${sizeText(H, u)}` : sizeText(big, u);
    words.textContent = describe(H, W, P); also.textContent = [H && `${W ? 'Height: ' : ''}${sizeText(H, u)} = ${otherSystem(H, u)}`, W && `Width: ${sizeText(W, u)} = ${otherSystem(W, u)}`].filter(Boolean).join('. ') + '.';
    // who stands next to it: the whole person, their hand, or a finger
    const list = [], hand = P * 0.108, fw = P * 0.0095;
    if (big >= 0.32) list.push({ name: 'Person', note: way.value === 'cm' ? sizeText(P, 'cm') : sizeText(P, 'ft'), more: way.value === 'cm' ? sizeText(P, 'ft', true) : `${Math.round(P * 100)} cm`, w: P * 0.24, h: P, art: PERSON, who: true });
    else if (big >= 0.025) list.push({ name: 'Person’s hand', note: sizeText(hand, /in|ft|yd/.test(u) ? 'in' : 'cm', true), w: hand * HAND.box[0] / HAND.box[1], h: hand, art: HAND });
    else { const show = Math.min(fw * 2.75, Math.max(fw * 0.9, big * 5)); list.push({ name: 'Finger', note: `${sizeText(fw, /in|ft|yd/.test(u) ? 'in' : 'mm', true)} wide`, w: fw, h: show, art: { box: [16, 16 * show / fw], art: FINGER.art } }); }
    // with one size only, the other side is just thick enough to see
    list.push({ name: 'Your size', note: label, w: W || H * 0.2, h: H || W * 0.07, mine: true });
    const k = other.value === 'auto' ? nearest(big) : other.value, t = THINGS[k]; if (t && (other.value !== 'auto' || big >= 0.025)) list.push({ name: t.name, note: sizeText(Math.max(...t.size), u, u === 'ft') + (t.size[1] >= t.size[0] ? ' tall' : ' long'), w: t.size[0], h: t.size[1], art: t });
    paint(list, u);
    sayLater(words.textContent);
  }
  let last = null;
  function paint(list, u) {
    last = [list, u]; const full = stage.clientWidth || 700, small = full < 560, left = small ? 50 : 66, high = small ? 300 : 400, top = 26, foot = small ? 76 : 62, gap = small ? 10 : 34, least = small ? (full - left - gap * list.length) / list.length : 130, room = full - left - gap * list.length;
    const maxH = Math.max(...list.map((i) => i.h)), need = (k) => list.reduce((s, i) => s + Math.max(least, i.w * k), 0);
    let k = high / maxH; if (need(k) > room) { let lo = 0, hi = k; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (need(m) > room + 0.5) hi = m; else lo = m; } k = lo; }
    const tallest = maxH * k, floor = top + Math.max(tallest, small ? 90 : 120), all = floor + foot, one = UNIT[u][1], step = niceStep((floor - top) / k / one, Math.max(2, Math.min(7, (floor - top) / 42)));
    let s = '', x = left + gap;
    for (let v = 0; v * one * k <= floor - top + 1; v += step) { const y = (floor - v * one * k).toFixed(1); if (v) s += `<path d="M${left} ${y}H${full}" stroke="#e4e0d0"/>`; s += `<path d="M${left - 9} ${y}H${left}" stroke="#17150f" stroke-width="1.5"/><text x="${left - 13}" y="${+y + 5}" text-anchor="end" font-size="14" fill="#57523f">${+(+v.toPrecision(8)).toFixed(6)}</text>`; }
    s += `<path d="M${left} ${top - 8}V${floor}" stroke="#17150f" stroke-width="1.5"/><text x="${left - 13}" y="${top - 12}" text-anchor="end" font-size="14" font-weight="600" fill="#17150f">${u}</text>`;
    const spare = Math.max(0, room - need(k)) / list.length;
    for (const i of list) {
      const slot = Math.max(least, i.w * k) + spare, w = i.w * k, H = i.h * k, cx = x + slot / 2, x0 = cx - w / 2, y0 = floor - H;
      if (i.mine) s += `<rect x="${x0.toFixed(2)}" y="${y0.toFixed(2)}" width="${Math.max(w, 1).toFixed(2)}" height="${Math.max(H, 1).toFixed(2)}" fill="#ffd21f" stroke="#17150f" stroke-width="${Math.min(2, Math.max(0.6, Math.min(w, H) / 6)).toFixed(2)}"/>`;
      else s += `<svg x="${x0.toFixed(2)}" y="${y0.toFixed(2)}" width="${w.toFixed(3)}" height="${H.toFixed(3)}" viewBox="0 0 ${i.art.box.join(' ')}" preserveAspectRatio="none"><g fill="${i === list[0] ? '#17150f' : '#a39f90'}" color="#a39f90">${i.art.art}</g></svg>`;
      if (Math.max(H, w) < 12) s += `<path d="M${cx} ${floor - H - 44}V${floor - H - 9}m-6 -8l6 8l6 -8" fill="none" stroke="#c0261a" stroke-width="2.5"/>`; // too small to notice without an arrow
      const lines = (t, width) => { const out = ['']; for (const q of t.split(' ')) { const n = out.length - 1; if (out[n] && (out[n] + q).length * 7.6 > width) out.push(q); else out[n] += (out[n] ? ' ' : '') + q; } return out; };
      let y = floor + 22; const text = (l, extra) => { for (const q of l) { s += `<text x="${cx}" y="${y}" text-anchor="middle" font-size="${small ? 14 : 16}" ${extra}>${esc(q)}</text>`; y += small ? 17 : 20; } };
      text(lines(i.name, slot), 'font-weight="600" fill="#17150f"'); text([...lines(i.note, slot), ...(i.more ? [i.more] : [])], 'fill="#57523f"'); x += slot + gap; i.foot = y;
    }
    s += `<path d="M${left} ${floor}H${full}" stroke="#17150f" stroke-width="3"/>`;
    const end = Math.max(all, ...list.map((i) => i.foot)); dims = [full, end];
    svg = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="${id}" width="${full}" height="${end}" viewBox="0 0 ${full} ${end}" font-family="${FONT}"><title id="${id}">${esc(`${list.map((i) => `${i.name}, ${i.note}${i.more ? `, ${i.more}` : ''}`).join('; ')}. ${words.textContent}`)}</title>${s}</svg>`;
    stage.innerHTML = svg;
  }
  async function picture() {
    try {
      const { openImage, encode } = await import('../lib/imagefile.js'), z = 2400 / dims[0], big = svg.replace(/width="[\d.]+" height="[\d.]+"/, `width="2400" height="${Math.round(dims[1] * z)}"`), img = await openImage(new File([big], 'x.svg', { type: 'image/svg+xml' }));
      const c = h('canvas', { width: 2400 + 120, height: Math.round(dims[1] * z) + 120 }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 60, 60, 2400, c.height - 120); save(await encode(c, 'png'), 'size-comparison.png');
    } catch (e) { toast(message(e)); }
  }
  root.append(h('div', { class: 'row sizeform' }, field('Height', tall), field('Width or length', wide), field('Unit', unit)), st.el, stage, words, also,
    h('div', { class: 'row' }, field('Person’s height in', way), cmField, feetField, inchField, field('Also show', other)), h('div', { class: 'row' }, saveBtn),
    notes('Everything in the drawing has the same scale. With only one size filled in, the yellow bar has no real thickness.', 'You can also type the unit yourself, such as 1.8 m or 5 ft 11 in.', 'Small things are shown next to the person’s hand, and very small things next to a finger.', 'The other objects have typical sizes. Real ones differ a little.'));
  show(); let wideNow = 0; const ro = new ResizeObserver(() => { if (stage.clientWidth !== wideNow) { wideNow = stage.clientWidth; if (last && svg) paint(...last); } }); ro.observe(stage);
  draw();
  return () => ro.disconnect();
}
