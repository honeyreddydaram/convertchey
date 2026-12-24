// Sizes in everyday words, and the simple drawings used to compare them with a person. Everything is in metres.
export const UNIT = { mm: ['Millimetres (mm)', 0.001], cm: ['Centimetres (cm)', 0.01], m: ['Metres (m)', 1], km: ['Kilometres (km)', 1000], in: ['Inches (in)', 0.0254], ft: ['Feet and inches (ft)', 0.3048], yd: ['Yards (yd)', 0.9144] };
const NAMES = { mm: /^(mm|millimet(er|re)s?)$/, cm: /^(cms?|centimet(er|re)s?)$/, m: /^(m|met(er|re)s?)$/, km: /^(kms?|kilomet(er|re)s?)$/, in: /^(in|inch|inches|"|”|″|'')$/, ft: /^(ft|foot|feet|'|’|′)$/, yd: /^(yds?|yards?)$/ };
const unitOf = (s) => Object.keys(NAMES).find((k) => NAMES[k].test(s));

// "180", "1.8 m", "5'11", "5 ft 11 in" -> metres. NaN when it is not a size.
export function parseSize(text, unit = 'cm') {
  const s = text.trim().toLowerCase().replace(/(\d),(\d{3})(?!\d)/g, '$1$2').replace(/(\d),(\d)/g, '$1.$2'), N = '(\\d*\\.?\\d+|\\d+\\.)', FT = '(?:ft|foot|feet|\'|’|′)', two = s.match(new RegExp(`^${N}\\s*${FT}\\s*(?:and\\s*)?${N}\\s*(?:in|inch|inches|"|”|″|'')?$`));
  if (two) return +two[1] * 0.3048 + +two[2] * 0.0254;
  const one = s.match(new RegExp(`^${N}\\s*(\\D*)$`)); if (!one) return NaN;
  const u = one[2] ? unitOf(one[2].trim().replace(/\.$/, '')) : unit; return u ? +one[1] * UNIT[u][1] : NaN;
}
const trim = (x) => String(+x.toPrecision(x >= 1000 ? 5 : 4)).replace(/\B(?=(\d{3})+$)/g, x >= 10000 && Number.isInteger(+x.toPrecision(5)) ? ',' : '');
export function sizeText(m, unit, about) { // about: whole inches and at most three figures
  if (about) m = unit === 'ft' && m < 30 && m > 0.0254 ? Math.round(m / 0.0254) * 0.0254 : +(m / UNIT[unit][1]).toPrecision(m / UNIT[unit][1] >= 100 ? 3 : 2) * UNIT[unit][1];
  if (unit === 'ft' && m < 304.8 && m >= 0.0254) { let inch = Math.round(m / 0.0254 * 10) / 10, ft = Math.floor(inch / 12 + 1e-9); inch = Math.round((inch - ft * 12) * 10) / 10; return [ft && `${ft} ft`, (inch || !ft) && `${inch} in`].filter(Boolean).join(' '); }
  if (unit === 'ft' && m < 0.0254) unit = 'in';
  return `${trim(m / UNIT[unit][1])} ${unit}`;
}
export const otherSystem = (m, unit) => (/^(in|ft|yd)$/.test(unit) ? sizeText(m, m < 0.01 ? 'mm' : m < 3 ? 'cm' : m < 1000 ? 'm' : 'km') : m >= 1609 ? `${trim(m / 1609.344)} miles` : sizeText(m, m < 0.3048 ? 'in' : 'ft'));

const BODY = [[0.07, 'ankle'], [0.28, 'knee'], [0.4, 'mid-thigh'], [0.52, 'hip'], [0.61, 'waist'], [0.72, 'chest'], [0.82, 'shoulder'], [0.88, 'chin'], [0.94, 'eyes']];
const times = (r) => (r >= 100 ? Math.round(r).toLocaleString('en') : r >= 10 ? String(Math.round(r)) : String(+r.toFixed(1)));
export function describe(tall, wide, person) { // one or two plain sentences
  const out = [], r = tall / person;
  if (tall) {
    if (Math.abs(r - 1) <= 0.015) out.push('It is as tall as the person.');
    else if (r > 1 && r < 1.1) out.push('It is a little taller than the person.');
    else if (r > 1) out.push(`It is ${times(r)} times as tall as the person.`);
    else if (r > 0.96) out.push('It is almost as tall as the person.');
    else if (r > 0.05) out.push(`Standing on the floor, it reaches about to the person’s ${BODY.reduce((a, b) => (Math.abs(b[0] - r) < Math.abs(a[0] - r) ? b : a))[1]}.`);
    else out.push(smallWords(tall, person, 'tall'));
  }
  if (wide) {
    const q = wide / person;
    if (q >= 1.05) out.push(`It is as wide as ${times(q)} people lying in a row, head to toe.`); else if (q > 0.95) out.push('It is as wide as the person is tall.');
    else if (q > 0.12) out.push(`Its width is ${Math.round(q * 100)}% of the person’s height.`); else if (!tall) out.push(smallWords(wide, person, 'wide'));
  }
  return out.join(' ');
}
function smallWords(x, person, way) { const h = x / (person * 0.108), f = x / (person * 0.0095); return h >= 0.25 ? `It is ${Math.round(h * 100)}% as ${way} as the person’s hand is long.` : f >= 1.1 ? `It is as ${way} as ${times(f)} fingers side by side.` : f > 0.9 ? `It is as ${way} as a finger is wide.` : `It is ${Math.max(1, Math.round(f * 100))}% of the width of a finger.`; }

/* Drawings: box is the size of the drawing's own sheet, size is the real size [width, height] */
const r = (x, y, w, h, q = 0, c = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${q}"${c ? ` fill="${c}"` : ''}/>`;
const W = '#fff', grid = (x, y, nx, ny, w, h, gx, gy) => Array.from({ length: nx * ny }, (_, i) => r(x + (i % nx) * gx, y + Math.floor(i / nx) * gy, w, h, 0, W)).join('');
export const PERSON = { box: [240, 1000], art: `<circle cx="120" cy="66" r="66"/><path d="M62 146H178Q226 146 226 200V506A21 21 0 0 1 184 506V232H176V974A26 26 0 0 1 124 974V566H116V974A26 26 0 0 1 64 974V232H56V506A21 21 0 0 1 14 506V200Q14 146 62 146Z"/>` };
export const HAND = { box: [112, 184], art: `${r(29, 21, 17, 100, 8.5)}${r(48, 0, 17.5, 110, 8.7)}${r(67.5, 11, 17, 110, 8.5)}${r(86.5, 38, 15, 84, 7.5)}<path d="M29 84H101.5V132Q101.5 158 88 184H45Q38 164 26 146L3 111A8.7 8.7 0 0 1 17 101L29 115Z"/>` };
export const FINGER = { box: [16, 44], art: `<path d="M0 44V8A8 8 0 0 1 16 8V44Z"/>${r(4, 1.6, 8, 9.5, 4, '#8d8a80')}` };
const wheel = (x, y, q) => `<circle cx="${x}" cy="${y}" r="${q}" fill="#17150f"/><circle cx="${x}" cy="${y}" r="${q * 0.45}" fill="#fff"/>`;
export const THINGS = {
  card: { name: 'Bank card', size: [0.0856, 0.054], box: [856, 540], art: `${r(0, 0, 856, 540, 32)}${r(0, 80, 856, 100, 0, W)}${r(80, 330, 300, 50, 0, W)}` },
  phone: { name: 'Phone', size: [0.0715, 0.147], box: [715, 1470], art: `${r(0, 0, 715, 1470, 100)}${r(45, 45, 625, 1380, 65, W)}${r(255, 80, 205, 50, 25)}` },
  bottle: { name: 'Water bottle', size: [0.066, 0.23], box: [66, 230], art: '<path d="M22 0H44V14H42V30Q42 46 56 54Q66 60 66 76V220Q66 230 56 230H10Q0 230 0 220V76Q0 60 10 54Q24 46 24 30V14H22Z"/><path d="M0 105H66V160H0Z" fill="#fff" opacity=".75"/>' },
  paper: { name: 'A4 paper', size: [0.21, 0.297], box: [210, 297], art: `${r(0, 0, 210, 297)}${r(6, 6, 198, 285, 0, W)}${[40, 62, 84, 106, 128, 150].map((y) => r(28, y, y === 150 ? 90 : 154, 7)).join('')}` },
  chair: { name: 'Chair', size: [0.45, 0.9], box: [45, 90], art: `${r(0, 0, 6, 90, 2)}${r(0, 42, 45, 7, 2)}${r(39, 44, 6, 46, 2)}${r(3, 8, 5, 26, 2)}` },
  door: { name: 'Door', size: [0.86, 2.03], box: [86, 203], art: `${r(0, 0, 86, 203)}${r(14, 14, 58, 74, 0, W)}${r(14, 116, 58, 72, 0, W)}<circle cx="77" cy="102" r="4" fill="#fff"/>` },
  bike: { name: 'Bicycle', size: [1.75, 1.05], box: [175, 105], art: '<g fill="none" stroke="currentColor" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"><circle cx="35" cy="71" r="31.7"/><circle cx="140" cy="71" r="31.7"/><path d="M35 71L62 28H118L82 71H35M82 71L58 14M48 13H68M140 71L114 12H128"/></g>' },
  car: { name: 'Car', size: [4.5, 1.45], box: [450, 145], art: `<path d="M8 118Q0 118 2 100L6 74Q8 62 24 59L84 50L132 12Q146 2 166 2H262Q282 2 298 14L346 50L416 62Q442 67 446 90L448 106Q449 118 438 118Z"/><path d="M112 50L146 23Q154 17 166 17H202V50ZM216 17H258Q272 17 284 26L316 50H216Z" fill="#fff"/>${wheel(95, 113, 32)}${wheel(352, 113, 32)}` },
  bus: { name: 'Bus', size: [12, 3.1], box: [1200, 310], art: `${r(0, 0, 1200, 275, 30)}${grid(45, 45, 7, 1, 120, 100, 140, 0)}${r(1040, 45, 120, 190, 6, W)}${wheel(230, 262, 48)}${wheel(900, 262, 48)}` },
  house: { name: 'House, two floors', size: [9, 8], box: [900, 800], art: `<path d="M450 0L900 300H840V800H60V300H0Z"/>${grid(150, 340, 3, 1, 130, 130, 235, 0)}${r(150, 560, 130, 130, 0, W)}${r(620, 560, 130, 130, 0, W)}${r(385, 540, 130, 260, 0, W)}` },
  block: { name: 'Building, 10 floors', size: [18, 31], box: [180, 310], art: `${r(0, 0, 180, 310)}${grid(18, 16, 5, 9, 18, 16, 31.5, 29)}${r(75, 279, 30, 31, 0, W)}` },
  eiffel: { name: 'Eiffel Tower', size: [125, 330], box: [125, 330], art: '<path d="M61 0H64L66 45L72 130L76 190H80V200H77Q86 260 100 274H106V284H108Q114 312 125 330H96Q88 292 62.5 292Q37 292 29 330H0Q11 312 17 284H19V274H25Q39 260 48 200H45V190H49L53 130L59 45Z"/><path d="M62.5 212L74 272H51Z" fill="#fff"/>' },
  burj: { name: 'Burj Khalifa', size: [150, 828], box: [150, 828], art: '<path d="M73 0H77L79 190H84V270H91V350H98V430H106V510H114V590H123V670H134V750H150V828H0V750H12V690H22V610H32V530H42V450H51V370H59V290H66V200H71Z"/>' },
  everest: { name: 'Mount Everest', size: [16000, 8849], box: [1600, 885], art: '<path d="M0 885L330 520L430 590L800 0L1010 330L1090 280L1600 885Z"/><path d="M800 0L920 188L860 240L800 170L735 260L665 215Z" fill="#fff"/>' },
};
export function nearest(size) { // the familiar thing closest in size
  return Object.keys(THINGS).reduce((a, b) => { const d = (k) => Math.abs(Math.log(Math.max(...THINGS[k].size) / size)); return d(b) < d(a) ? b : a; });
}
export function niceStep(range, most) { const raw = range / most, p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 5, 10].map((n) => n * p).find((s) => s >= raw * 0.999); }
