// Colours are kept as {r, g, b, a} with r, g, b from 0 to 1.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const r = (x, d = 0) => +x.toFixed(d) + 0;

export function hslToRgb(h, s, l) {
  const f = (n) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return { r: f(0), g: f(8), b: f(4) };
}
export function rgbToHsl({ r: R, g, b }) {
  const mx = Math.max(R, g, b), mn = Math.min(R, g, b), d = mx - mn, l = (mx + mn) / 2;
  const h = !d ? 0 : mx === R ? ((g - b) / d + 6) % 6 : mx === g ? (b - R) / d + 2 : (R - g) / d + 4;
  return { h: h * 60, s: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l, v: mx, sv: mx ? d / mx : 0 };
}
export function cmykToRgb(c, m, y, k) { return { r: (1 - c) * (1 - k), g: (1 - m) * (1 - k), b: (1 - y) * (1 - k) }; }
const lin = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const gam = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
export function rgbToOklch(c) {
  const [R, G, B] = [c.r, c.g, c.b].map(lin);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(a, b);
  return { L, C, h: C < 1e-4 ? 0 : (Math.atan2(b, a) * 180 / Math.PI + 360) % 360 };
}
export function oklchToRgb(L, C, h) {
  const a = C * Math.cos(h * Math.PI / 180), b = C * Math.sin(h * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return {
    r: gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  };
}

// names: a function that resolves CSS names such as "tomato" (needs a browser), or nothing.
export function parseColor(text, names) {
  const t = text.trim().toLowerCase();
  let m = t.match(/^#?([0-9a-f]{3,8})$/);
  if (m && [3, 4, 6, 8].includes(m[1].length)) {
    const h = m[1].length < 6 ? [...m[1]].map((c) => c + c).join('') : m[1];
    const n = h.match(/../g).map((x) => parseInt(x, 16) / 255);
    return { r: n[0], g: n[1], b: n[2], a: n[3] ?? 1 };
  }
  m = t.match(/^(rgba?|hsla?|hsv|hsb|cmyk|oklch)\s*\(?([^)]*)\)?$/);
  if (m) {
    const p = m[2].split(/[\s,/]+/).filter(Boolean);
    const num = p.map((x) => parseFloat(x)), pc = (i, scale = 1) => (p[i]?.endsWith('%') ? num[i] / 100 : num[i] / scale);
    const need = m[1] === 'cmyk' ? 4 : 3;
    if (num.length >= need && !num.some(Number.isNaN)) {
      const a = num.length > need ? clamp(pc(need)) : 1;
      const hue = ((num[0] % 360) + 360) % 360;
      const pct = (i) => clamp(num[i] / 100);
      let c;
      if (m[1].startsWith('rgb')) c = { r: pc(0, 255), g: pc(1, 255), b: pc(2, 255) };
      else if (m[1].startsWith('hsl')) c = hslToRgb(hue, pct(1), pct(2));
      else if (m[1] === 'cmyk') c = cmykToRgb(pct(0), pct(1), pct(2), pct(3));
      else if (m[1] === 'oklch') c = oklchToRgb(pc(0), p[1].endsWith('%') ? num[1] / 100 * 0.4 : num[1], ((num[2] % 360) + 360) % 360);
      else { const v = pct(2), l = v * (1 - pct(1) / 2); c = hslToRgb(hue, l && l < 1 ? (v - l) / Math.min(l, 1 - l) : 0, l); }
      return { r: clamp(c.r), g: clamp(c.g), b: clamp(c.b), a };
    }
  }
  const named = names && /^[a-z]+$/.test(t) && names(t);
  if (named) return parseColor(named);
  throw new Error('Enter a colour such as #1e90ff, rgb(30, 144, 255), hsl(210, 100%, 56%) or a name like tomato.');
}

const hex2 = (x) => Math.round(x * 255).toString(16).padStart(2, '0');
export const toHex = (c) => '#' + hex2(c.r) + hex2(c.g) + hex2(c.b) + (c.a < 1 ? hex2(c.a) : '');
export function allFormats(c) {
  const b = [c.r, c.g, c.b].map((x) => Math.round(x * 255));
  const { h, s, l, v, sv } = rgbToHsl(c), o = rgbToOklch(c), k = 1 - v;
  const cm = [c.r, c.g, c.b].map((x) => (v ? (1 - x - k) / v : 0));
  const A = c.a < 1 ? r(c.a, 2) : null, al = (sep) => (A === null ? '' : sep + A);
  return [
    ['HEX', toHex(c)],
    ['RGB', `rgb${A === null ? '' : 'a'}(${b.join(', ')}${al(', ')})`],
    ['HSL', `hsl${A === null ? '' : 'a'}(${r(h) % 360}, ${r(s * 100)}%, ${r(l * 100)}%${al(', ')})`],
    ['HSV / HSB', `hsv(${r(h) % 360}, ${r(sv * 100)}%, ${r(v * 100)}%)`],
    ['CMYK', `cmyk(${[...cm, k].map((x) => r(x * 100) + '%').join(', ')})`],
    ['OKLCH', `oklch(${r(o.L * 100, 1)}% ${r(o.C, 3)} ${r(o.h, 1)}${al(' / ')})`],
  ];
}
export const luminance = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
export function contrast(a, b) { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
