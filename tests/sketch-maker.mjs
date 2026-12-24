// Draws pretend hand sketches: shaky lines on unevenly lit, grainy paper.
export function paper(w, h, { shade = 0.35, grain = 5, seed = 7 } = {}) {
  let r = seed; const rnd = () => { r = (r * 1103515245 + 12345) % 2147483648; return r / 2147483648; }, ink = new Float32Array(w * h);
  const dab = (x, y, s) => { for (let j = Math.floor(y - s - 1); j <= y + s + 1; j++) for (let i = Math.floor(x - s - 1); i <= x + s + 1; i++) if (i >= 0 && j >= 0 && i < w && j < h) { const a = Math.min(1, Math.max(0, s + 0.5 - Math.hypot(i - x, j - y))); ink[j * w + i] = Math.max(ink[j * w + i], a); } };
  const path = (f, L, { wide = 2.2, shake = 2 } = {}) => { // f(t) -> [x, y]
    const waves = Array.from({ length: 4 }, (_, i) => [(rnd() - 0.5) * shake / (1 + i * 0.7), 0.004 * (1 + i * 1.7) * (0.7 + rnd()), rnd() * 6.3, rnd() * 6.3]);
    for (let s = 0; s <= L; s += 0.7) { const [x, y] = f(s / L); dab(x + waves.reduce((t, [a, k, p]) => t + a * Math.sin(k * s * 6.3 + p), 0), y + waves.reduce((t, [a, k, , p]) => t + a * Math.sin(k * s * 6.3 + p), 0), wide * (0.9 + 0.2 * Math.sin(s / 40))); }
  };
  const line = (a, b, o) => path((t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], Math.hypot(b[0] - a[0], b[1] - a[1]), o);
  const arc = (c, R, a, b, o) => path((t) => [c[0] + R * Math.cos(a + (b - a) * t), c[1] + R * Math.sin(a + (b - a) * t)], Math.abs(b - a) * R, o);
  const fill = (test) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (test(i, j)) ink[j * w + i] = 1; };
  const photo = (tilt = 0, dark = 0.22) => { // turned a little, as a hand-held photo would be
    const out = new Uint8Array(w * h), c = Math.cos(tilt), s = Math.sin(tilt);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = (x - w / 2) * c + (y - h / 2) * s + w / 2, v = -(x - w / 2) * s + (y - h / 2) * c + h / 2, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, g = (p, q) => (p < 0 || q < 0 || p >= w || q >= h ? 0 : ink[q * w + p]), k = (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b; out[y * w + x] = Math.max(0, Math.min(255, 228 * (1 - shade * (0.6 * x / w + 0.4 * y / h)) * (1 - k * (1 - dark)) + (rnd() + rnd() - 1) * grain)); }
    return { gray: out, w, h };
  };
  return { path, line, arc, fill, photo };
}
export function enginePlan(o) { // 1000 wide, 600 high plate: 2 holes, one with centre lines, a slot, a cut corner
  const p = paper(1400, 1000, o), { line, arc } = p;
  line([200, 200], [1200, 201]); line([1201, 197], [1199, 700]); line([1200, 700], [998, 902]); line([1003, 900], [200, 899]); line([199, 903], [201, 199]);
  arc([450, 450], 120, 0.4, 0.4 + 2 * Math.PI + 0.02); line([290, 450], [610, 450]); line([450, 290], [450, 610]);
  arc([850, 400], 60, 0, 2 * Math.PI);
  line([700, 700], [900, 700]); line([900, 780], [700, 780]); arc([700, 740], 40, Math.PI / 2, Math.PI * 1.5); arc([900, 740], 40, -Math.PI / 2, Math.PI / 2);
  return p;
}
