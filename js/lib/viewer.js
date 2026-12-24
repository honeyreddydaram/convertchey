// A window onto a drawing or a page: drag to move, buttons, keys or pinch to zoom, and jump from change to change.
import { h, say } from '../ui.js';

export const COLOURS = { same: '#8d8a80', old: '#c0261a', new: '#0b7a3b', edit: '#b35900' };

// scene: { width, height, paint(ctx, scale, view), boxes: [[x0, y0, x1, y1]...], views: [[id, name]...], name }
export function viewer(scene) {
  const { width: W0, height: H0 } = scene, W = W0 || H0 || 1, H = H0 || W0 || 1, big = Math.max(W, H);
  const canvas = h('canvas', { 'aria-hidden': 'true' }), g = canvas.getContext('2d');
  const stage = h('div', { class: 'stage', tabindex: '0', role: 'group', 'aria-label': `${scene.name}. Arrow keys move it, plus and minus zoom, 0 shows everything.` }, canvas);
  let k = 1, x = 0, y = 0, w = 0, high = 0, view = scene.views?.[0]?.[0], now = -1, frame = 0, fitted = true;
  const least = () => Math.min(w / W, high / H) * 0.94;
  const queue = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
  function draw() {
    const r = Math.min(3, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(high * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(high * r); }
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.setTransform(k * r, 0, 0, k * r, x * r, y * r); g.save(); scene.paint(g, k, view); g.restore();
    const b = scene.boxes?.[now];
    if (b && view === scene.views?.[0]?.[0]) { const p = 8 / k; g.setLineDash([]); g.strokeStyle = '#fff'; g.lineWidth = 6 / k; g.strokeRect(b[0] - p, b[1] - p, b[2] - b[0] + 2 * p, b[3] - b[1] + 2 * p); g.strokeStyle = '#0b57d0'; g.lineWidth = 3 / k; g.strokeRect(b[0] - p, b[1] - p, b[2] - b[0] + 2 * p, b[3] - b[1] + 2 * p); }
  }
  function keep() { const m = 40; x = Math.min(w - m, Math.max(m - W * k, x)); y = Math.min(high - m, Math.max(m - H * k, y)); queue(); }
  function fit() { k = least(); x = (w - W * k) / 2; y = (high - H * k) / 2; fitted = true; queue(); }
  function zoom(f, cx = w / 2, cy = high / 2) { const n = Math.min(least() * 400, Math.max(least() * 0.6, k * f)); x = cx - (cx - x) * n / k; y = cy - (cy - y) * n / k; k = n; fitted = false; keep(); }
  function show(i, quiet) {
    now = i; const b = scene.boxes[i]; if (!b) { queue(); return; }
    const s = Math.max(b[2] - b[0], b[3] - b[1], big * 0.06); k = Math.min(w, high) / (s * 2.6); k = Math.max(least(), Math.min(least() * 400, k));
    x = w / 2 - (b[0] + b[2]) / 2 * k; y = high / 2 - (b[1] + b[3]) / 2 * k; fitted = false; keep(); scene.onshow?.(i); if (!quiet) say(scene.tell?.(i) || `Change ${i + 1} of ${scene.boxes.length}`);
  }
  const held = new Map();
  stage.addEventListener('pointerdown', (e) => { if (e.button) return; stage.setPointerCapture(e.pointerId); held.set(e.pointerId, [e.offsetX, e.offsetY]); });
  stage.addEventListener('pointermove', (e) => {
    const p = held.get(e.pointerId); if (!p) return; const q = [e.offsetX, e.offsetY], other = [...held].find(([id]) => id !== e.pointerId)?.[1];
    if (other) { const d = (a) => Math.hypot(a[0] - other[0], a[1] - other[1]) || 1; zoom(d(q) / d(p), (q[0] + other[0]) / 2, (q[1] + other[1]) / 2); x += (q[0] - p[0]) / 2; y += (q[1] - p[1]) / 2; } else { x += q[0] - p[0]; y += q[1] - p[1]; }
    fitted = false; held.set(e.pointerId, q); keep();
  });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(n, (e) => held.delete(e.pointerId));
  stage.addEventListener('wheel', (e) => { // the page still scrolls until the drawing has been clicked
    if (!e.ctrlKey && document.activeElement !== stage) return; e.preventDefault(); zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 180), e.offsetX, e.offsetY);
  }, { passive: false });
  stage.addEventListener('keydown', (e) => {
    const s = 60, f = { ArrowLeft: () => { x += s; }, ArrowRight: () => { x -= s; }, ArrowUp: () => { y += s; }, ArrowDown: () => { y -= s; }, '+': () => zoom(1.4), '=': () => zoom(1.4), '-': () => zoom(1 / 1.4), 0: fit }[e.key];
    if (!f || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); if (/^Arrow/.test(e.key)) fitted = false; f(); if (e.key !== '0') keep();
  });
  const b = (t, f, aria) => h('button', { type: 'button', class: 'btn small', 'aria-label': aria, onclick: f }, t), many = scene.boxes?.length || 0;
  const step = (d) => show(now < 0 ? (d > 0 ? 0 : many - 1) : (now + d + many) % many);
  const pick = scene.views?.length > 1 && h('div', { class: 'segments', role: 'group', 'aria-label': 'Show' }, scene.views.map(([id, name]) => h('button', { type: 'button', class: 'btn small', 'aria-pressed': String(id === view), onclick: (e) => { view = id; for (const o of e.target.parentNode.children) o.setAttribute('aria-pressed', String(o === e.target)); queue(); } }, name)));
  const el = h('div', { class: 'viewer' }, h('div', { class: 'row tools' }, pick, many > 0 && [b('Previous change', () => step(-1)), b('Next change', () => step(1))], b('+', () => zoom(1.5), 'Zoom in'), b('−', () => zoom(1 / 1.5), 'Zoom out'), b('Show all', () => { now = -1; fit(); })), stage);
  const ro = new ResizeObserver(() => { const a = stage.clientWidth, c = stage.clientHeight; if (!a || (a === w && c === high)) return; const mid = [(w / 2 - x) / k, (high / 2 - y) / k]; w = a; high = c; if (fitted) fit(); else { x = w / 2 - mid[0] * k; y = high / 2 - mid[1] * k; keep(); } });
  ro.observe(stage);
  return { el, show, stage, close() { ro.disconnect(); cancelAnimationFrame(frame); },
    picture(side = 3000) { // the whole sheet with its changes, as a picture
      const s = side / big, m = 0.02 * side, c = h('canvas', { width: Math.round(W * s + 2 * m), height: Math.round(H * s + 2 * m) }), q = c.getContext('2d');
      q.fillStyle = '#fff'; q.fillRect(0, 0, c.width, c.height); q.setTransform(s, 0, 0, s, m, m); scene.paint(q, s / 2, view); return c;
    } };
}

/* ---------- drawings ---------- */
export function drawingScene(r) {
  const groups = {}; // everything with the same state is drawn in one go, which keeps large drawings quick
  for (const i of r.items) {
    const s = groups[i.state] ||= { line: new Path2D(), fill: new Path2D(), wide: [], text: [], dots: [] };
    if (i.text) { s.text.push(i); continue; }
    const p = i.fill ? s.fill : i.wide ? new Path2D() : s.line; if (i.wide && !i.fill) s.wide.push([p, i.wide]);
    for (const q of i.subs) { if (q.length === 2 || (q.length === 4 && q[0] === q[2] && q[1] === q[3])) { s.dots.push(q); continue; } p.moveTo(q[0], q[1]); for (let k = 2; k < q.length; k += 2) p.lineTo(q[k], q[k + 1]); if (i.closed) p.closePath(); }
  }
  const paint = (g, k, view) => {
    g.lineCap = g.lineJoin = 'round';
    for (const state of ['same', 'old', 'edit', 'new']) {
      const s = groups[state]; if (!s || (view === 'a' && state === 'new') || (view === 'b' && state === 'old') || (view === 'only' && state === 'same')) continue;
      const plain = view === 'a' || view === 'b', c = plain ? '#17150f' : COLOURS[state]; g.strokeStyle = g.fillStyle = c;
      g.globalAlpha = plain ? 0.35 : state === 'same' ? 0.18 : 0.4; g.fill(s.fill, 'evenodd'); g.globalAlpha = 1;
      g.setLineDash(state === 'old' && !plain ? [7 / k, 5 / k] : []); g.lineWidth = (plain ? 1.3 : state === 'same' ? 1 : 2.6) / k; g.stroke(s.line);
      for (const [p, wide] of s.wide) { g.lineWidth = Math.max(wide, g.lineWidth); g.globalAlpha = 0.6; g.stroke(p); g.globalAlpha = 1; }
      g.setLineDash([]); for (const q of s.dots) { g.beginPath(); g.arc(q[0], q[1], 3 / k, 0, 7); g.fill(); }
      g.font = '100px Arial, Helvetica, sans-serif';
      for (const t of s.text) {
        if (Math.hypot(t.m[2], t.m[3]) * k < 1.5) continue;
        g.save(); g.transform(...t.m); g.scale(1 / 71.6, 1 / 71.6); g.textAlign = t.ax === 1 ? 'right' : t.ax ? 'center' : 'left'; g.fillText(t.text, 0, 0);
        if (state === 'old' && !plain) { const l = g.measureText(t.text).width; g.fillRect(-l * t.ax, -40, l, 7); } g.restore();
      }
    }
  };
  return { width: r.width, height: r.height, paint };
}

/* ---------- pictures and pages ---------- */
// Compares two canvases dot by dot. Returns a picture of the changes and a box round each changed place.
export function comparePictures(a, b, { drawn = true } = {}) {
  const w = Math.max(a.width, b.width), H = Math.max(a.height, b.height);
  const get = (c) => { if (c.width === w && c.height === H) return c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, H).data; const t = h('canvas', { width: w, height: H }), g = t.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, w, H); g.drawImage(c, 0, 0); return g.getImageData(0, 0, w, H).data; };
  const p = get(a), q = get(b), n = w * H; let pale = 0;
  for (let i = 0; i < n * 4; i += 40) if (Math.min(q[i], q[i + 1], q[i + 2]) > 200) pale++;
  const plan = pale > n / 10 * 0.5, out = drawn && new ImageData(w, H), o = out && out.data; // on paper, dark means ink: gone ink is red and fresh ink is green
  const cell = Math.max(6, Math.round(Math.max(w, H) / 110)), cw = Math.ceil(w / cell), ch = Math.ceil(H / cell), hot = new Uint16Array(cw * ch), kinds = new Set();
  for (let yy = 0, i = 0; yy < H; yy++) for (let xx = 0; xx < w; xx++, i += 4) {
    const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])), la = p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11, lb = q[i] * 0.3 + q[i + 1] * 0.59 + q[i + 2] * 0.11;
    if (d <= 40) { if (o) { const v = 255 - (255 - lb) * (plan ? 0.5 : 0.4); o[i] = o[i + 1] = o[i + 2] = v; o[i + 3] = 255; } continue; }
    const c = (yy / cell | 0) * cw + (xx / cell | 0); if (hot[c] < 60000) hot[c]++;
    const kind = !plan || Math.abs(la - lb) < d * 0.35 ? 2 : la < lb ? 0 : 1; kinds.add(kind);
    if (o) { const ink = Math.min(1, 0.35 + d / 200), col = kind === 0 ? [192, 38, 26] : kind === 1 ? [11, 122, 59] : [215, 105, 0]; for (let z = 0; z < 3; z++) o[i + z] = 255 + (col[z] - 255) * ink; o[i + 3] = 255; }
  }
  const boxes = [], seen = new Uint8Array(cw * ch), on = (x, y) => x >= 0 && y >= 0 && x < cw && y < ch && hot[y * cw + x] > 0;
  for (let s = 0; s < cw * ch; s++) { // neighbouring changed squares become one place
    if (!hot[s] || seen[s]) continue; const go = [s]; seen[s] = 1; let x0 = cw, y0 = ch, x1 = 0, y1 = 0, sum = 0;
    while (go.length) { const c = go.pop(), x = c % cw, y = c / cw | 0; sum += hot[c]; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (on(x + i, y + j)) { const t = (y + j) * cw + x + i; if (!seen[t]) { seen[t] = 1; go.push(t); } } }
    if (sum >= 4) boxes.push([x0 * cell, y0 * cell, Math.min(w, (x1 + 1) * cell), Math.min(H, (y1 + 1) * cell)]);
  }
  let canvas = null; if (out) { canvas = h('canvas', { width: w, height: H }); canvas.getContext('2d').putImageData(out, 0, 0); }
  return { canvas, boxes, width: w, height: H, plan, kinds };
}
