// Turns a picture of a hand sketch into real drawing objects.
// trace({ gray, w, h, mode, pen }) -> { shapes, ... } in pixels, y pointing down. calm: how smooth the art becomes, 'keep', 'more' or 'most'. mode: 'engineer' (lines, circles, arcs), 'art' (flowing curves), 'solid' (filled black shapes).
const hyp = Math.hypot, PI = Math.PI;
const dist = (a, b) => hyp(a[0] - b[0], a[1] - b[1]);

/* ---------- finding the ink ---------- */
function blur(src, w, h, r) { // box blur, edges repeated
  const a = new Float32Array(w * h), b = new Float32Array(w * h), n = 2 * r + 1, cl = (i, m) => (i < 0 ? 0 : i > m ? m : i);
  for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let i = -r; i <= r; i++) s += src[o + cl(i, w - 1)]; for (let x = 0; x < w; x++) { a[o + x] = s / n; s += src[o + cl(x + r + 1, w - 1)] - src[o + cl(x - r, w - 1)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) s += a[cl(i, h - 1) * w + x]; for (let y = 0; y < h; y++) { b[y * w + x] = s / n; s += a[cl(y + r + 1, h - 1) * w + x] - a[cl(y - r, h - 1) * w + x]; } }
  return b;
}
function flat(gray, w, h) { // the picture divided by the brightness of the paper around each spot, so shadows disappear. 200 = paper
  const g = blur(gray, w, h, 1), B = 8, gw = Math.ceil(w / B), gh = Math.ceil(h / B); let m = new Float32Array(gw * gh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y / B | 0) * gw + (x / B | 0); if (g[y * w + x] > m[i]) m[i] = g[y * w + x]; }
  const R = Math.max(3, Math.ceil(Math.max(gw, gh) / 12));
  for (const [n, step, lines, jump] of [[gw, 1, gh, gw], [gh, gw, gw, 1]]) { const t = m.slice(); for (let l = 0; l < lines; l++) for (let i = 0; i < n; i++) { let v = 0; for (let j = Math.max(0, i - R); j <= Math.min(n - 1, i + R); j++) v = Math.max(v, t[l * jump + j * step]); m[l * jump + i * step] = v; } }
  m = blur(m, gw, gh, R); const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(gh - 1, Math.max(0, (y + 0.5) / B - 0.5)), y0 = fy | 0, y1 = Math.min(gh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) { const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) / B - 0.5)), x0 = fx | 0, x1 = Math.min(gw - 1, x0 + 1), tx = fx - x0, bg = (m[y0 * gw + x0] * (1 - tx) + m[y0 * gw + x1] * tx) * (1 - ty) + (m[y1 * gw + x0] * (1 - tx) + m[y1 * gw + x1] * tx) * ty; out[y * w + x] = Math.min(255, g[y * w + x] / Math.max(bg, 24) * 200); }
  }
  return out;
}
const NONE = 'No drawing was found in this picture. Use a dark pen on plain paper, take the photo in good light, and try “Faint pencil” if the lines are light.';
function levels(f, pen) {
  const hist = new Float64Array(256); for (const v of f) hist[v | 0]++;
  let paper = 130; for (let i = 130; i < 230; i++) if (hist[i] > hist[paper]) paper = i;
  let n = 0, s = 0; for (let i = paper; i < 256; i++) { n += hist[i]; s += hist[i] * (i - paper) ** 2; }
  const limit = paper - Math.min(45, Math.max(9, 4.2 * Math.sqrt(s / Math.max(1, n)))); let c = 0, dark = 0;
  for (let i = 0; i < limit; i++) c += hist[i]; if (c < 12) throw new Error(NONE);
  for (let k = 0; dark < limit && k < c * 0.12; dark++) k += hist[dark];
  const [a, b] = { faint: [0.3, 0.18], normal: [0.5, 0.33], dark: [0.72, 0.58] }[pen] || [0.5, 0.33];
  return { strong: Math.min(limit, paper - (paper - dark) * a), weak: Math.min(limit, paper - (paper - dark) * b) };
}
function parts(mask, w, h) { // connected groups of ink
  const id = new Int32Array(w * h), list = [null], st = [];
  for (let i = 0; i < id.length; i++) if (mask[i] && !id[i]) {
    const p = { n: 0, x0: w, y0: h, x1: 0, y1: 0, best: 255 }, k = list.push(p) - 1; id[i] = k; st.push(i);
    while (st.length) { const q = st.pop(), x = q % w, y = q / w | 0; p.n++; if (x < p.x0) p.x0 = x; if (x > p.x1) p.x1 = x; if (y < p.y0) p.y0 = y; if (y > p.y1) p.y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, j = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && mask[j] && !id[j]) { id[j] = k; st.push(j); } } }
  }
  return { id, list };
}
function inkOf(f, w, h, pen, solid) {
  const l = levels(f, pen), strong = l.strong, weak = solid ? strong : l.weak, mask = new Uint8Array(w * h); for (let i = 0; i < f.length; i++) mask[i] = f[i] < weak ? 1 : 0;
  const { id, list } = parts(mask, w, h); for (let i = 0; i < f.length; i++) if (id[i] && f[i] < list[id[i]].best) list[id[i]].best = f[i];
  const speck = Math.max(10, (Math.max(w, h) / 260) ** 2);
  for (const p of list) if (p) p.keep = p.best <= strong && p.n >= speck;
  // The table around the paper: a big blot that touches the edge of the photo
  const edge = new Set(); for (let x = 0; x < w; x++) { edge.add(id[x]); edge.add(id[(h - 1) * w + x]); } for (let y = 0; y < h; y++) { edge.add(id[y * w]); edge.add(id[y * w + w - 1]); }
  const deep = new Uint16Array(w * h), most = new Uint16Array(list.length); // half the thickness of the ink, roughly
  for (let y = 1; y < h; y++) for (let x = 1; x < w; x++) { const i = y * w + x; if (mask[i]) { deep[i] = 1 + Math.min(deep[i - 1], deep[i - w], deep[i - w - 1]); if (deep[i] > most[id[i]]) most[id[i]] = deep[i]; } }
  const usual = [...most].filter((v, i) => i && list[i].keep).sort((a, b) => a - b), mid = usual[usual.length >> 1] || 3; let border = false;
  for (const e of edge) if (e && most[e] > Math.max(18, mid * 4)) { list[e].keep = false; border = true; }
  for (let i = 0; i < f.length; i++) mask[i] = id[i] && list[id[i]].keep ? 1 : 0;
  // pinholes inside a pen line would become tiny loops
  const inv = new Uint8Array(w * h); for (let i = 0; i < inv.length; i++) inv[i] = mask[i] ? 0 : 1;
  const holes = parts(inv, w, h), small = solid ? 5 : Math.max(6, mid * mid * 0.4); for (let i = 0; i < inv.length; i++) if (holes.id[i] && holes.list[holes.id[i]].n < small) mask[i] = 1;
  return { mask, border, weak };
}

/* ---------- thinning to one pixel and following the lines ---------- */
function thin(mask, w, h) { // Guo-Hall
  const m = mask.slice(); for (let x = 0; x < w; x++) m[x] = m[(h - 1) * w + x] = 0; for (let y = 0; y < h; y++) m[y * w] = m[y * w + w - 1] = 0;
  let live = []; for (let i = 0; i < m.length; i++) if (m[i]) live.push(i);
  for (let changed = true, pass = 0; changed || pass % 2; pass++) {
    if (!(pass % 2)) changed = false; const gone = [];
    for (const i of live) {
      const a = m[i - w], b = m[i - w + 1], c = m[i + 1], d = m[i + w + 1], e = m[i + w], f = m[i + w - 1], g = m[i - 1], k = m[i - w - 1];
      const C = (!a & (b | c)) + (!c & (d | e)) + (!e & (f | g)) + (!g & (k | a)); if (C !== 1) continue;
      const N = Math.min((k | a) + (b | c) + (d | e) + (f | g), (a | b) + (c | d) + (e | f) + (g | k)); if (N < 2 || N > 3) continue;
      if (pass % 2 ? ((e | f | !k) & g) : ((a | b | !d) & c)) continue; gone.push(i);
    }
    if (gone.length) { changed = true; for (const i of gone) m[i] = 0; live = live.filter((i) => m[i]); }
  }
  return { m, live };
}
function graph(m, live, w) { // edges between ends and crossings: { a, b, p: [[x, y], ...] }
  const near = (i) => { const o = []; for (const d of [-w, 1, w, -1]) if (m[i + d]) o.push(i + d); for (const [d, p, q] of [[-w + 1, -w, 1], [w + 1, w, 1], [w - 1, w, -1], [-w - 1, -w, -1]]) if (m[i + d] && !m[i + p] && !m[i + q]) o.push(i + d); return o; };
  const nb = new Map(live.map((i) => [i, near(i)])), node = new Map(), nodes = [], edges = [], xy = (i) => [i % w, i / w | 0];
  for (const i of live) if (nb.get(i).length !== 2 && !node.has(i)) { // touching crossing points count as one
    const k = nodes.length, all = [i], cross = nb.get(i).length > 2; node.set(i, k);
    if (cross) for (let j = 0; j < all.length; j++) for (const n of nb.get(all[j])) if (!node.has(n) && nb.get(n).length > 2) { node.set(n, k); all.push(n); }
    const c = all.map(xy); nodes.push([c.reduce((s, p) => s + p[0], 0) / c.length, c.reduce((s, p) => s + p[1], 0) / c.length]);
  }
  const used = new Set();
  const walk = (from, i, k) => { const p = [xy(from)]; let last = from; for (;;) { p.push(xy(i)); if (node.has(i)) return { a: k, b: node.get(i), p }; used.add(i); const n = nb.get(i).find((q) => q !== last && !(node.has(q) && p.length === 2 && node.get(q) === k && q === from)); if (n === undefined) return { a: k, b: k, p }; last = i; i = n; } };
  for (const [i, k] of node) for (const n of nb.get(i)) { if (node.has(n)) { if (node.get(n) > k) edges.push({ a: k, b: node.get(n), p: [xy(i), xy(n)] }); } else if (!used.has(n)) edges.push(walk(i, n, k)); }
  for (const i of live) if (!node.has(i) && !used.has(i)) { const p = [xy(i)]; used.add(i); let last = i, c = nb.get(i)[0]; while (c !== undefined && c !== i) { p.push(xy(c)); used.add(c); const n = nb.get(c).find((q) => q !== last); last = c; c = n; } if (p.length > 5) edges.push({ a: -1, b: -1, p, ring: true }); }
  return { nodes, edges };
}
const span = (p) => { let s = 0; for (let i = 1; i < p.length; i++) s += dist(p[i], p[i - 1]); return s; };

// Cleans the skeleton and joins the pieces of one pen line through crossings. Returns [{ p, closed, group }]
function chains({ nodes, edges }, pen) {
  const up = nodes.map((_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, deg = () => { const d = new Map(); for (const e of edges) if (!e.ring) for (const q of [e.a, e.b]) d.set(find(q), (d.get(find(q)) || 0) + 1); return d; };
  for (const e of edges) e.len = span(e.p);
  let d = deg(); // two crossings very close together are really one
  for (const e of edges) if (!e.ring && e.len < pen * 1.3 && d.get(find(e.a)) > 2 && d.get(find(e.b)) > 2 && find(e.a) !== find(e.b)) { const a = find(e.a), b = find(e.b); nodes[a] = [(nodes[a][0] + nodes[b][0]) / 2, (nodes[a][1] + nodes[b][1]) / 2]; up[b] = a; e.gone = true; }
  edges = edges.filter((e) => !e.gone && !(e.a >= 0 && find(e.a) === find(e.b) && e.len < pen * 3)); d = deg();
  edges = edges.filter((e) => { if (e.ring) return true; const x = d.get(find(e.a)), y = d.get(find(e.b)); return !(e.len < pen * 1.6 && ((x === 1 && y > 2) || (y === 1 && x > 2))); }); d = deg(); // whiskers
  const loose = [...d].filter(([, n]) => n === 1).map(([k]) => k), gap = pen * 2.4; // small gaps where the pen left the paper
  const pairs = []; const cell = new Map(), key = (x, y) => `${Math.floor(x / gap)},${Math.floor(y / gap)}`; for (const k of loose) { const c = key(...nodes[k]); if (!cell.has(c)) cell.set(c, []); cell.get(c).push(k); }
  for (const k of loose) for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (const j of cell.get(key(nodes[k][0] + x * gap, nodes[k][1] + y * gap)) || []) if (j > k && dist(nodes[k], nodes[j]) < gap) pairs.push([dist(nodes[k], nodes[j]), k, j]);
  const taken = new Set(); for (const [, k, j] of pairs.sort((a, b) => a[0] - b[0])) if (!taken.has(k) && !taken.has(j)) { taken.add(k).add(j); nodes[k] = [(nodes[k][0] + nodes[j][0]) / 2, (nodes[k][1] + nodes[j][1]) / 2]; up[j] = k; }
  const at = new Map(), group = nodes.map((_, i) => i), root = (i) => { while (group[i] !== i) i = group[i] = group[group[i]]; return i; };
  edges.forEach((e, i) => { e.i = i; e.link = [null, null]; if (e.ring) return; e.a = find(e.a); e.b = find(e.b); group[root(e.a)] = root(e.b); for (const s of [0, 1]) { const k = s ? e.b : e.a; if (!at.has(k)) at.set(k, []); at.get(k).push([e, s]); } });
  const away = (e, s) => { const p = s ? e.p.slice().reverse() : e.p; let a = null, l = 0; for (let i = 1; i < p.length; i++) { l += dist(p[i], p[i - 1]); if (!a && l >= pen * 0.8) a = p[i]; if (l >= pen * 3.4) { return ang(a, p[i]); } } return ang(l > pen * 1.5 && a ? a : p[0], p.at(-1)); };
  const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  for (const ends of at.values()) {
    if (ends.length === 1) continue; const dir = ends.map(([e, s]) => away(e, s)), c = [];
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) c.push([PI - Math.abs(((dir[i] - dir[j]) % (2 * PI) + 3 * PI) % (2 * PI) - PI), i, j]);
    const done = new Set(); for (const [t, i, j] of c.sort((a, b) => a[0] - b[0])) if (!done.has(i) && !done.has(j) && (ends.length === 2 || t < 0.6)) { done.add(i).add(j); ends[i][0].link[ends[i][1]] = ends[j]; ends[j][0].link[ends[j][1]] = ends[i]; }
  }
  const cut = (e) => { // the skeleton bends a little next to a crossing, so those few points are replaced by the crossing itself
    if (e.ring) return e.p; const A = nodes[e.a], B = nodes[e.b], many = (k) => at.get(k).length > 2; let p = e.p;
    if (many(e.a)) p = p.filter((q, i) => i > p.length / 2 || dist(q, A) > pen * 0.9); if (many(e.b)) p = p.filter((q, i) => i < p.length / 2 || dist(q, B) > pen * 0.9);
    return [A, ...p.filter((q) => dist(q, A) > 0.7 && dist(q, B) > 0.7), B];
  };
  const seen = new Set(), out = [];
  const run = (e, s) => { let p = [], closed = false; const first = e; for (;;) { seen.add(e.i); const q = cut(e); if (s) q.reverse(); p.push(...(p.length ? q.slice(1) : q)); const n = e.link[1 - s]; if (!n) break; if (seen.has(n[0].i)) { closed = n[0] === first; break; } [e, s] = n; } if (closed) p.pop(); return { p, closed }; };
  for (const e of edges) if (e.ring) out.push({ p: e.p, closed: true, group: `r${e.i}` });
  for (const pass of [0, 1]) for (const e of edges) if (!e.ring && !seen.has(e.i) && (pass || !e.link[0] || !e.link[1])) { const g = root(e.a); out.push({ ...run(e, e.link[0] ? (e.link[1] ? 0 : 1) : 0), group: g }); }
  return out.filter((c) => c.p.length > 1);
}
function even(p, closed, step) { // equal steps along the line
  const q = closed ? [...p, p[0]] : p, L = span(q), n = Math.max(closed ? 8 : 1, Math.round(L / step)), o = []; let i = 1, s = 0, d = dist(q[0], q[1]);
  for (let k = 0; k <= n; k++) { const t = L * k / n; while (s + d < t && i < q.length - 1) { s += d; i++; d = dist(q[i - 1], q[i]); } const u = d ? Math.min(1, (t - s) / d) : 0; o.push([q[i - 1][0] + (q[i][0] - q[i - 1][0]) * u, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * u]); }
  if (closed) o.pop(); return o;
}
function smooth(p, closed, s) { // Gaussian; s in points. Ends stay where they are
  const r = Math.ceil(s * 2.5), k = Array.from({ length: r + 1 }, (_, i) => Math.exp(-i * i / (2 * s * s))), n = p.length;
  return p.map((_, i) => { const R = closed ? r : Math.min(r, i, n - 1 - i); let x = 0, y = 0, t = 0; for (let j = -R; j <= R; j++) { const q = p[((i + j) % n + n) % n], w = k[Math.abs(j)]; x += q[0] * w; y += q[1] * w; t += w; } return [x / t, y / t]; });
}

/* ---------- Engineer: straight lines, circles and arcs ---------- */
function sums(p) { const S = [new Float64Array(9)]; const [ox, oy] = p[0]; for (const q of p) { const x = q[0] - ox, y = q[1] - oy, z = x * x + y * y, l = S.at(-1), a = new Float64Array(9); [1, x, y, x * x, y * y, x * y, x * z, y * z, z].forEach((v, i) => { a[i] = l[i] + v; }); S.push(a); } return { S, ox, oy }; }
function fitLine({ S, ox, oy }, i, j) { const a = S[i], b = S[j + 1], n = b[0] - a[0], mx = (b[1] - a[1]) / n, my = (b[2] - a[2]) / n, xx = (b[3] - a[3]) / n - mx * mx, yy = (b[4] - a[4]) / n - my * my, xy = (b[5] - a[5]) / n - mx * my, t = Math.atan2(2 * xy, xx - yy) / 2; return { c: [mx + ox, my + oy], t, rms: Math.sqrt(Math.max(0, (xx + yy) / 2 - Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy))) }; }
function fitCircle({ S, ox, oy }, i, j) {
  const a = S[i], b = S[j + 1], v = b.map((x, k) => x - a[k]), n = v[0], mx = v[1] / n, my = v[2] / n, mz = v[8] / n, xx = v[3] / n - mx * mx, yy = v[4] / n - my * my, xy = v[5] / n - mx * my, xz = v[6] / n - mx * mz, yz = v[7] / n - my * mz, D = 2 * (xx * yy - xy * xy); if (Math.abs(D) < 1e-9) return null;
  const x = (xz * yy - yz * xy) / D, y = (yz * xx - xz * xy) / D; return { c: [x + ox, y + oy], r: Math.sqrt(Math.max(0, mz - 2 * x * mx - 2 * y * my + x * x + y * y)) };
}
const offLine = (p, i, j, l) => { const x = -Math.sin(l.t), y = Math.cos(l.t); let m = 0; for (let k = i, st = Math.max(1, (j - i) / 40 | 0); k <= j; k += st) m = Math.max(m, Math.abs((p[k][0] - l.c[0]) * x + (p[k][1] - l.c[1]) * y)); return Math.max(m, Math.abs((p[j][0] - l.c[0]) * x + (p[j][1] - l.c[1]) * y)); };
const offCircle = (p, i, j, C) => { let s = 0, m = 0, n = 0; for (let k = i, st = Math.max(1, (j - i) / 40 | 0); k <= j; k += st) { const e = Math.abs(dist(p[k], C.c) - C.r); s += e * e; m = Math.max(m, e); n++; } return [Math.sqrt(s / n), m]; };
const sweep = (p, i, j, c) => { let s = 0, l = Math.atan2(p[i][1] - c[1], p[i][0] - c[0]); for (let k = i + 1; k <= j; k++) { const a = Math.atan2(p[k][1] - c[1], p[k][0] - c[0]); let d = a - l; if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; s += d; l = a; } return s; };
function corners(p, eps) { // the points a rough polygon through the line would use
  const keep = [0, p.length - 1], st = [[0, p.length - 1]]; while (st.length) { const [a, b] = st.pop(); if (b - a < 2) continue; const L = dist(p[a], p[b]) || 1e-9; let m = 0, k = 0; for (let i = a + 1; i < b; i++) { const e = L < 1e-6 ? dist(p[i], p[a]) : Math.abs((p[b][0] - p[a][0]) * (p[a][1] - p[i][1]) - (p[a][0] - p[i][0]) * (p[b][1] - p[a][1])) / L; if (e > m) { m = e; k = i; } } if (m > eps) { keep.push(k); st.push([a, k], [k, b]); } }
  return keep.sort((a, b) => a - b);
}
function pieces(p, pen, size) { // the cheapest way to describe the points with lines and arcs
  let c, eps = pen * 0.35; do { c = corners(p, eps); eps *= 1.4; } while (c.length > 90);
  for (let i = 0; i < c.length - 1; i++) { const g = c[i + 1] - c[i]; if (g > p.length / 10 && g > 12 && c.length < 100) { c.splice(i + 1, 0, c[i] + (g >> 1)); i++; } } // a few extra places to split
  const F = sums(p), n = c.length, best = [0], from = [null];
  for (let j = 1; j < n; j++) {
    best[j] = Infinity;
    for (let i = j - 1; i >= 0; i--) {
      if (best[i] + 1 >= best[j]) continue; const a = c[i], b = c[j], L = dist(p[a], p[b]), trimA = a + Math.min(2, (b - a) >> 3), trimB = b - Math.min(2, (b - a) >> 3), len = b - a;
      const tol = pen * 0.22 + Math.min(size * 0.0065, 0.009 * Math.max(L, len * 0.6)), short = len < pen * 1.5 ? 1.2 : 0; const l = fitLine(F, trimA, trimB), cl = 1 + short + (l.rms / tol) ** 2;
      if (best[i] + cl < best[j] && L > len * 0.8 && best[i] + cl + (offLine(p, a, b, l) / (tol * 2.8)) ** 2 < best[j]) { best[j] = best[i] + cl + (offLine(p, a, b, l) / (tol * 2.8)) ** 2; from[j] = { i, a, b, line: l }; }
      if (len > pen * 2.2 && l.rms > tol * 0.45) { const C = fitCircle(F, trimA, trimB); if (C && C.r < size * 2 && C.r > pen * 0.7) { const [rms] = offCircle(p, a, b, C), ca = 1.75 + short + (rms / (tol * 1.15)) ** 2; if (best[i] + ca < best[j]) { const s = sweep(p, a, b, C.c); if (Math.abs(s) > 0.4) { best[j] = best[i] + ca; from[j] = { i, a, b, arc: C, s }; } } } }
    }
    if (!from[j]) { const l = fitLine(F, c[j - 1], c[j]); best[j] = best[j - 1] + 9; from[j] = { i: j - 1, a: c[j - 1], b: c[j], line: l }; }
  }
  const out = []; for (let j = n - 1; j > 0; j = from[j].i) out.unshift(from[j]); return out;
}
function engineer(list, pen, size) {
  const L = [], arcs = [], circles = [], free = []; // L: { c, t, e: [end, end], len }
  for (const ch of list) {
    let p = smooth(even(ch.p, ch.closed, 1), ch.closed, Math.max(1, pen * 0.35)); const F = sums(p), n = p.length, C = n > 12 && fitCircle(F, 0, n - 1); let round = null;
    if (C && C.r > pen * 0.8 && C.r < size) {
      const [rms, max] = offCircle(p, 0, n - 1, C), turn = Math.abs(sweep(p, 0, n - 1, C.c)) + (ch.closed ? n > 0 && 0.02 : 0), whole = ch.closed ? turn > 5.5 : turn > 5.4 && dist(p[0], p.at(-1)) < C.r * 0.6;
      if (whole && turn < 7.6 && rms < C.r * 0.085 && max < C.r * 0.26) round = { C, sure: rms < C.r * 0.016 || C.r < pen * 2.5 };
    }
    if (round?.sure) { circles.push(round.C); continue; }
    if (ch.closed) { let k = 0, m = -1; const g = Math.max(3, Math.min(n >> 3, Math.round(pen * 1.6))); for (let i = 0; i < n; i++) { const a = p[(i - g + n) % n], b = p[(i + g) % n], t = dist(p[i], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); if (t > m) { m = t; k = i; } } p = [...p.slice(k), ...p.slice(0, k), p[k]]; }
    let s = pieces(p, pen, size);
    if (ch.closed && s.some((x) => x.arc) && s.some((x) => x.line)) { const k = s.filter((x) => x.line).reduce((a, b) => (b.b - b.a > a.b - a.a ? b : a)).a; if (k) { p = [...p.slice(k, -1), ...p.slice(0, k + 1)]; s = pieces(p, pen, size); } } // start where a straight side starts, not inside a round end
    if (round) { const straight = s.filter((x) => x.line && x.b - x.a > round.C.r * 0.5), l = straight.reduce((t, x) => t + x.b - x.a, 0); if (l < p.length * 0.55 || (straight.length > 7 && l < p.length * 0.9)) { circles.push(round.C); continue; } }
    const way = (x, end) => { if (x.line) { const u = [Math.cos(x.line.t), Math.sin(x.line.t)]; return dot(u, sub(p[x.b], p[x.a])) < 0 ? [-u[0], -u[1]] : u; } const r = unit(sub(p[end ? x.b : x.a], x.arc.c)), k = Math.sign(x.s); return [-r[1] * k, r[0] * k]; }, bend = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b)))), g = Math.round(pen * 2), nb = (i) => s[ch.closed ? (i + s.length) % s.length : i], held = (i) => s[i].arc && nb(i - 1)?.line && nb(i + 1)?.line, loose = (i, j) => (s[i].arc && s[j].arc) || (s[i].arc && !held(i)) || (s[j].arc && !held(j));
    // lines and arcs that would show a kink where the pen made none: a free curve, so it becomes a smooth one
    if (s.some((x, i) => i && loose(i - 1, i) && bend(way(s[i - 1], true), way(x, false)) > 0.2 && bend(unit(sub(p[x.a], p[Math.max(0, x.a - g)])), unit(sub(p[Math.min(p.length - 1, x.a + g)], p[x.a]))) < 0.4)) { free.push(ch); continue; }
    let last = null; const head = { x: p[0] }; let at = head;
    s.forEach((x, i) => {
      const end = i === s.length - 1 && ch.closed ? head : { x: p[x.b] }, o = x.line ? { c: x.line.c, t: x.line.t, e: [at, end], len: dist(p[x.a], p[x.b]) } : { C: x.arc, s: x.s, mid: p[(x.a + x.b) >> 1], e: [at, end], len: x.b - x.a };
      (x.line ? L : arcs).push(o); o.prev = last; last = o; at = end;
    });
  }
  // turn the whole drawing so its main direction is level: the paper is never quite straight in a photo
  let tilt = 0; const long = L.filter((l) => l.len > size * 0.05), all = long.reduce((s, l) => s + l.len, 0), m90 = (t) => ((t % (PI / 2)) + PI * 0.75) % (PI / 2) - PI / 4;
  if (all) { let b = 0; for (let d = -12; d <= 12; d += 0.25) { const r = d * PI / 180, s = long.reduce((q, l) => q + l.len * Math.max(0, 1 - Math.abs(m90(l.t - r)) / 0.05), 0); if (s > b * 1.0001 || (Math.abs(s - b) < 1e-9 && Math.abs(r) < Math.abs(tilt))) { b = s; tilt = r; } } if (b < all * 0.3) tilt = 0; }
  if (tilt) {
    const near = long.filter((l) => Math.abs(m90(l.t - tilt)) < 0.05); tilt += near.reduce((s, l) => s + m90(l.t - tilt) * l.len, 0) / near.reduce((s, l) => s + l.len, 0);
    const c = Math.cos(-tilt), s = Math.sin(-tilt), T = (q) => [q[0] * c - q[1] * s, q[0] * s + q[1] * c], done = new Set();
    for (const o of [...L, ...arcs]) { for (const e of o.e) if (!done.has(e)) { done.add(e); e.x = T(e.x); } if (o.C) { o.C = { ...o.C, c: T(o.C.c) }; o.mid = T(o.mid); } else { o.c = T(o.c); o.t -= tilt; } } for (const C of circles) C.c = T(C.c); for (const c of free) c.p = c.p.map(T);
  }
  for (const l of L) { // nearly level, upright or 45° becomes exact
    const deg = l.t * 180 / PI, give = l.len < size * 0.06 ? 9 : 5.5; for (const [a, g] of [[0, give], [90, give], [45, 4], [135, 4], [30, 2], [60, 2], [120, 2], [150, 2]]) { const d = ((deg - a) % 180 + 270) % 180 - 90; if (Math.abs(d) < g) { l.t = a * PI / 180; l.exact = a; break; } }
    l.u = [Math.cos(l.t), Math.sin(l.t)]; if (l.exact === 0) l.u = [1, 0]; if (l.exact === 90) l.u = [0, 1]; l.n = [-l.u[1], l.u[0]]; l.k = l.n[0] * l.c[0] + l.n[1] * l.c[1];
  }
  for (const l of L) { const q = l.prev; if (q && !q.C && q.exact !== undefined && q.exact === l.exact && Math.abs(q.k * (q.n[0] * l.n[0] + q.n[1] * l.n[1]) - l.k) < pen * 1.2) { l.k = (q.k * q.len * Math.sign(q.n[0] * l.n[0] + q.n[1] * l.n[1]) + l.k * l.len) / (q.len + l.len); l.e = [q.e[0], l.e[1]]; l.len += q.len; l.prev = q.prev; q.gone = true; } }
  const lines = L.filter((l) => !l.gone);
  for (const a of [0, 90]) { // lines that continue each other share one level
    const s = lines.filter((l) => l.exact === a).sort((x, y) => x.k - y.k), ax = a ? 1 : 0, ends = (l) => l.e.map((e) => e.x[ax]).sort((x, y) => x - y); let g = [];
    const flush = () => { if (g.length > 1) { const w = g.reduce((t, l) => t + l.len, 0), k = g.reduce((t, l) => t + l.k * l.len, 0) / w; for (const l of g) l.k = k; } g = []; };
    for (const l of s) { const [p, q] = ends(l); if (g.length && (l.k - g[0].k > pen * 0.8 + size * 0.004 || g.some((o) => { const [r, t] = ends(o); return Math.min(q, t) - Math.max(p, r) > pen; }))) flush(); g.push(l); } flush();
  }
  // ends that nearly meet become one corner
  const ends = [...new Set([...lines, ...arcs].flatMap((o) => o.e))], R = pen * 1.6 + size * 0.004; for (const e of ends) { e.by = []; e.up = e; } for (const o of [...lines, ...arcs]) for (const e of o.e) e.by.push(o);
  const top = (e) => { while (e.up !== e) e = e.up; return e; }, sorted = ends.slice().sort((a, b) => a.x[0] - b.x[0]);
  for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length && sorted[j].x[0] - sorted[i].x[0] < R; j++) { const a = sorted[i], b = sorted[j]; if (dist(a.x, b.x) < R && !a.by.some((o) => b.by.includes(o) && o.len < R * 2.5)) { const x = top(a), y = top(b); if (x !== y) y.up = x; } }
  const knots = new Map(); for (const e of ends) { const t = top(e); if (!knots.has(t)) knots.set(t, []); knots.get(t).push(e); }
  const meet = (ls, x, far) => { // the point closest to all these lines, or x itself if they run nearly the same way
    let a = 1e-7, b = 0, c = 1e-7, d = 1e-7 * x[0], e = 1e-7 * x[1]; for (const l of ls) { a += l.n[0] ** 2; b += l.n[0] * l.n[1]; c += l.n[1] ** 2; d += l.n[0] * l.k; e += l.n[1] * l.k; }
    const D = a * c - b * b, q = [(d * c - e * b) / D, (e * a - d * b) / D]; if (D > 0.03 && dist(q, x) < far) return q; const l = ls.slice().sort((p, r) => r.len - p.len)[0], t = l.k - l.n[0] * x[0] - l.n[1] * x[1]; return [x[0] + l.n[0] * t, x[1] + l.n[1] * t];
  };
  for (const a of arcs) { // an arc that flows into a line on both sides touches both exactly
    const [K, M] = a.e.map((e) => knots.get(top(e)).flatMap((x) => x.by)), l = K.find((o) => o !== a && !o.C), m = M.find((o) => o !== a && !o.C && o !== l); if (K.length !== 2 || M.length !== 2 || !l || !m) continue;
    const g = [l, m].map((q) => q.n[0] * a.C.c[0] + q.n[1] * a.C.c[1] - q.k), off = 0.3 * a.C.r + pen * 0.5; if (g.some((x) => Math.abs(Math.abs(x) - a.C.r) > off)) continue;
    const D = l.n[0] * m.n[1] - l.n[1] * m.n[0]; let c, rad = a.C.r;
    if (Math.abs(D) < 0.05) { const s = Math.sign(l.n[0] * m.n[0] + l.n[1] * m.n[1]), mid = (l.k + m.k * s) / 2, t = mid - l.n[0] * a.C.c[0] - l.n[1] * a.C.c[1]; rad = Math.abs(l.k - m.k * s) / 2; c = [a.C.c[0] + l.n[0] * t, a.C.c[1] + l.n[1] * t]; } else { const p = l.k + Math.sign(g[0]) * rad, q = m.k + Math.sign(g[1]) * rad; c = [(p * m.n[1] - q * l.n[1]) / D, (q * l.n[0] - p * m.n[0]) / D]; }
    if (dist(c, a.C.c) > off * 1.5 || rad < pen * 0.5) continue; const T = [l, m].map((q) => { const t = q.n[0] * c[0] + q.n[1] * c[1] - q.k; return [c[0] - q.n[0] * t, c[1] - q.n[1] * t]; });
    a.C = { c, r: rad }; a.fixed = true; a.e.forEach((e, i) => { for (const x of knots.get(top(e))) x.fix = T[i]; });
  }
  const spots = [];
  for (const es of knots.values()) {
    const x = [0, 1].map((i) => es.reduce((s, e) => s + e.x[i], 0) / es.length), by = [...new Set(es.flatMap((e) => e.by))], ls = by.filter((o) => !o.C); let p = ls.length ? meet(ls, x, R * 2.4) : x;
    const free = by.length === 1 || ls.every((l) => Math.abs(l.n[0] * ls[0].n[0] + l.n[1] * ls[0].n[1]) > 0.98); if (es[0].fix) p = es[0].fix; spots.push({ es, by, ls, free: free && !es[0].fix, p, x }); for (const e of es) e.at = p;
  }
  for (const s of spots) if (s.free && s.ls.length) { // an end that stops at another line or circle should touch it exactly
    let b = R * 1.3, hit = null; const l0 = s.ls[0];
    for (const l of lines) if (!s.by.includes(l) && Math.abs(l.n[0] * l0.u[0] + l.n[1] * l0.u[1]) > 0.3) { const g = Math.abs(l.n[0] * s.p[0] + l.n[1] * s.p[1] - l.k), t = l.e.map((e) => l.u[0] * e.at[0] + l.u[1] * e.at[1]).sort((x, y) => x - y), q = l.u[0] * s.p[0] + l.u[1] * s.p[1]; if (g < b && q > t[0] - R && q < t[1] + R) { b = g; hit = () => meet([l0, l], s.p, R * 3); } }
    for (const C of circles) { const g = Math.abs(dist(s.p, C.c) - C.r); if (g < b) { b = g; hit = () => { const d = l0.n[0] * C.c[0] + l0.n[1] * C.c[1] - l0.k, h = Math.sqrt(Math.max(0, C.r ** 2 - d * d)), f = [C.c[0] - l0.n[0] * d, C.c[1] - l0.n[1] * d], o = [h, -h].map((t) => [f[0] + l0.u[0] * t, f[1] + l0.u[1] * t]); return o.sort((x, y) => dist(x, s.p) - dist(y, s.p))[0]; }; } }
    if (hit) { s.p = hit(); for (const e of s.es) e.at = s.p; }
  }
  const out = [];
  for (const l of lines) { const [a, b] = l.e.map((e) => e.at); if (dist(a, b) > pen * 0.7) out.push({ line: [a, b] }); }
  for (const a of arcs) {
    const [p, q] = a.e.map((e) => e.at), g = dist(p, q), from = a.fixed ? p : a.e[0].x, t0 = Math.atan2(from[1] - a.C.c[1], from[0] - a.C.c[0]); let turn = a.s; if (a.fixed) { turn = Math.atan2(q[1] - a.C.c[1], q[0] - a.C.c[0]) - t0; while (turn < a.s - PI) turn += 2 * PI; while (turn > a.s + PI) turn -= 2 * PI; } const m = [a.C.c[0] + a.C.r * Math.cos(t0 + turn / 2), a.C.c[1] + a.C.r * Math.sin(t0 + turn / 2)]; if (g < pen * 0.5 && Math.abs(a.s) < 5) continue;
    if (g < 1e-6 || Math.abs(a.s) > 6) out.push({ circle: a.C }); else out.push({ arc: [p, m, q] });
  }
  // one circle drawn twice, or a very slightly different size around the same centre, stays as drawn; the centres are brought together
  circles.sort((a, b) => b.r - a.r); for (let i = 0; i < circles.length; i++) for (let j = 0; j < i; j++) if (dist(circles[i].c, circles[j].c) < Math.min(pen * 1.2, circles[i].r * 0.25)) { circles[i].c = circles[j].c; break; }
  for (const C of circles) out.push({ circle: C }); for (const c of free) for (const b of curves(c.p, c.closed, pen, Math.max(0.7, pen * 0.22), pen * 2)) out.push({ curve: b });
  return out;
}

/* ---------- Art: smooth curves (Schneider's method) ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1], unit = (a) => { const l = hyp(...a) || 1; return [a[0] / l, a[1] / l]; };
const bez = (b, t) => { const u = 1 - t, c = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [0, 1].map((i) => c[0] * b[0][i] + c[1] * b[1][i] + c[2] * b[2][i] + c[3] * b[3][i]); };
function fitCurve(p, a, b, ta, tb, tol, out) {
  const P0 = p[a], P3 = p[b], L = dist(P0, P3); if (b - a < 2) { out.push([P0, add(P0, ta, L / 3), add(P3, tb, L / 3), P3]); return; }
  let u = [0]; for (let i = a + 1; i <= b; i++) u.push(u.at(-1) + dist(p[i], p[i - 1])); const all = u.at(-1) || 1; u = u.map((x) => x / all); let c, worst, at;
  for (let go = 0; go < 5; go++) {
    let a00 = 0, a01 = 0, a11 = 0, x0 = 0, x1 = 0;
    for (let i = 0; i < u.length; i++) { const t = u[i], s = 1 - t, b0 = s * s * s, b1 = 3 * t * s * s, b2 = 3 * t * t * s, b3 = t * t * t, A = [ta[0] * b1, ta[1] * b1], B = [tb[0] * b2, tb[1] * b2], r = [p[a + i][0] - P0[0] * (b0 + b1) - P3[0] * (b2 + b3), p[a + i][1] - P0[1] * (b0 + b1) - P3[1] * (b2 + b3)]; a00 += dot(A, A); a01 += dot(A, B); a11 += dot(B, B); x0 += dot(A, r); x1 += dot(B, r); }
    const D = a00 * a11 - a01 * a01; let l = Math.abs(D) > 1e-12 ? (x0 * a11 - x1 * a01) / D : 0, r = Math.abs(D) > 1e-12 ? (a00 * x1 - a01 * x0) / D : 0; if (l < all * 0.02 || r < all * 0.02 || l > all * 2 || r > all * 2) l = r = L / 3;
    c = [P0, add(P0, ta, l), add(P3, tb, r), P3]; worst = 0; at = (a + b) >> 1; for (let i = 1; i < u.length - 1; i++) { const e = dist(bez(c, u[i]), p[a + i]); if (e > worst) { worst = e; at = a + i; } }
    if (worst < tol) { out.push(c); return; } if (worst > tol * 5) break;
    u = u.map((t, i) => { const q = bez(c, t), s = 1 - t, d1 = [0, 1].map((k) => 3 * (s * s * (c[1][k] - c[0][k]) + 2 * s * t * (c[2][k] - c[1][k]) + t * t * (c[3][k] - c[2][k]))), d2 = [0, 1].map((k) => 6 * (s * (c[2][k] - 2 * c[1][k] + c[0][k]) + t * (c[3][k] - 2 * c[2][k] + c[1][k]))), e = sub(q, p[a + i]), n = dot(d1, d1) + dot(e, d2); return n ? Math.min(1, Math.max(0, t - dot(e, d1) / n)) : t; });
    for (let i = 1; i < u.length; i++) if (u[i] < u[i - 1]) u[i] = u[i - 1];
  }
  const g = Math.min(4, at - a, b - at), t = unit(sub(p[at - Math.max(1, g)], p[at + Math.max(1, g)])); fitCurve(p, a, at, ta, t, tol, out); fitCurve(p, at, b, [-t[0], -t[1]], tb, tol, out);
}
function curves(p, closed, pen, tol, soft, small) { // -> list of Bézier chains, broken only at real corners. soft: how much to smooth, in pixels
  const st = Math.max(1, pen * 0.25), raw = smooth(even(p, closed, st), closed, 1), n = raw.length, straight = (a, b) => [[a, add(a, sub(b, a), 1 / 3), add(a, sub(b, a), 2 / 3), b]]; if (n < 4) return [straight(raw[0], raw.at(-1))];
  const at = (i) => raw[closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))], g = Math.max(3, Math.round(pen * 1.4 / st)), dir = (i, d, k) => unit(sub(at(i + d * k), at(i + d * Math.max(1, Math.round(k / 3)))));
  const turn = (i, k) => (!closed && (i < k || i >= n - k) ? 0 : PI - Math.acos(Math.min(1, Math.max(-1, dot(dir(i, -1, k), dir(i, 1, k)))))), T = raw.map((_, i) => turn(i, g)), sharp = [];
  if (n > 4 * g && !(small && closed)) for (let i = 0; i < n; i++) if (T[i] > (small ? 1.1 : 0.55) && turn(i, 2 * g) > T[i] * 0.7 && T[i] - ((T[((i - 2 * g) % n + n) % n] || 0) + (T[(i + 2 * g) % n] || 0)) / 2 > 0.35) { let top = true; for (let j = -g; j <= g && top; j++) { const v = T[((i + j) % n + n) % n] || 0; if (j && (v > T[i] || (v === T[i] && j < 0))) top = false; } if (top) sharp.push(i); }
  const tip = (i) => { // where the two sides of a corner would meet: pens and thinning round it off a little
    const a = at(i - 2 * g), b = at(i + 2 * g), u = dir(i, -1, 2 * g), v = dir(i, 1, 2 * g), D = u[0] * v[1] - u[1] * v[0]; if (Math.abs(D) < 0.3) return at(i); const w = sub(b, a), t = (w[0] * v[1] - w[1] * v[0]) / D, q = add(a, u, t); return dist(q, at(i)) < pen * 1.6 ? q : at(i); };
  const tan = (a, i, d) => unit(sub(a[Math.max(0, Math.min(a.length - 1, i + d * Math.min(4, a.length - 1)))], a[i])), one = (a, ta, tb) => { const o = []; fitCurve(a, 0, a.length - 1, ta || tan(a, 0, 1), tb || tan(a, a.length - 1, -1), tol, o); return o; };
  if (closed && !sharp.length) { const q = smooth(raw, true, soft / st), t = unit(sub(q[2], q[n - 2])); return [one([...q, q[0]], t, [-t[0], -t[1]])]; }
  const cuts = closed ? [...sharp, sharp[0] + n] : [0, ...sharp, n - 1], tips = new Map(sharp.map((i) => [i, tip(i)])), skip = Math.max(1, Math.round(g * 0.6)), out = [];
  for (let c = 0; c < cuts.length - 1; c++) { const a = cuts[c], b = cuts[c + 1], A = tips.get(a % n), B = tips.get(b % n), mid = []; for (let i = a + (A ? skip : 0); i <= b - (B ? skip : 0); i++) mid.push(at(i)); const q = even([...(A ? [A] : []), ...mid, ...(B ? [B] : [])], false, st); if (q.length < 2) continue; out.push(...(q.length < 4 ? straight(q[0], q.at(-1)) : one(smooth(q, false, soft / st)))); }
  return [out];
}

/* ---------- Solid shapes: the edge of the ink, finer than a pixel ---------- */
function edges(f, mask, w, h, level) {
  const W = w + 2, v = (x, y) => (x < 1 || y < 1 || x > w || y > h ? 255 : !mask[(y - 1) * w + x - 1] ? Math.max(level + 1, f[(y - 1) * w + x - 1]) : Math.min(level - 0.5, f[(y - 1) * w + x - 1])), next = new Map();
  const H = (x, y) => (y * W + x) * 2, V = (x, y) => (y * W + x) * 2 + 1; // a crossing on the side to the right of, or below, a grid point
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
    const a = v(x, y) < level, b = v(x + 1, y) < level, c = v(x + 1, y + 1) < level, d = v(x, y + 1) < level, k = a * 8 + b * 4 + c * 2 + d; if (!k || k === 15) continue;
    const t = H(x, y), r = V(x + 1, y), o = H(x, y + 1), l = V(x, y), put = (p, q) => next.set(p, q); // ink stays on the same side all the way round
    switch (k) { case 1: put(l, o); break; case 2: put(o, r); break; case 3: put(l, r); break; case 4: put(r, t); break; case 5: put(l, t); put(r, o); break; case 6: put(o, t); break; case 7: put(l, t); break; case 8: put(t, l); break; case 9: put(t, o); break; case 10: put(t, r); put(o, l); break; case 11: put(t, r); break; case 12: put(r, l); break; case 13: put(r, o); break; default: put(o, l); }
  }
  const spot = (e) => { const i = e >> 1, x = i % W, y = i / W | 0, a = v(x, y), b = e & 1 ? v(x, y + 1) : v(x + 1, y), t = Math.min(0.95, Math.max(0.05, (level - a) / (b - a))); return e & 1 ? [x - 1, y - 1 + t] : [x - 1 + t, y - 1]; };
  const loops = []; while (next.size) { const s = next.keys().next().value, p = []; let e = s; while (next.has(e)) { const n = next.get(e); next.delete(e); p.push(spot(e)); e = n; } if (p.length > 5) loops.push(p); }
  return loops;
}
const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const inside = (q, p) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > q[1]) !== (p[j][1] > q[1]) && q[0] < (p[j][0] - p[i][0]) * (q[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };

export function trace({ gray, w, h, mode = 'engineer', pen: kind = 'normal', calm = 'more' }, tell = () => {}) {
  tell(0.1, 'Finding the lines…'); const f = flat(gray, w, h), { mask, border, weak } = inkOf(f, w, h, kind, mode === 'solid'); let ink = 0; for (const m of mask) ink += m; if (!ink) throw new Error(NONE);
  if (ink > w * h * 0.6 && mode !== 'solid') throw new Error('This picture is mostly dark. For art with big black areas, choose “Art: solid black shapes”.');
  if (mode === 'solid') {
    const all = edges(f, mask, w, h, weak).filter((p) => Math.abs(area(p)) > 12), way = area(all.reduce((a, b) => (Math.abs(area(b)) > Math.abs(area(a)) ? b : a))) < 0, out = all.filter((p) => (area(p) < 0) === way).map((p) => ({ p, s: Math.abs(area(p)), holes: [] })).sort((a, b) => a.s - b.s), set = new Set(out.map((o) => o.p));
    for (const o of out) o.box = o.p.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [1e9, 1e9, -1e9, -1e9]);
    for (const p of all) if (!set.has(p)) { const q = p[0]; out.find((o) => q[0] >= o.box[0] && q[0] <= o.box[2] && q[1] >= o.box[1] && q[1] <= o.box[3] && o.s > Math.abs(area(p)) && inside(q, o.p))?.holes.push(p); }
    tell(0.6, 'Drawing the shapes…'); const fine = Math.max(0.55, Math.max(w, h) / 2600);
    return { shapes: out.map((o) => ({ solid: [o.p, ...o.holes].map((p) => curves(p, true, 4, fine, { keep: 1.2, more: 2.5, most: 6 }[calm])[0]) })), border };
  }
  tell(0.3, 'Following the lines…'); const { m, live } = thin(mask, w, h), pen = Math.max(2, ink / Math.max(1, live.length)), list = chains(graph(m, live, w), pen);
  if (!list.length) throw new Error(NONE); let box = [1e9, 1e9, -1e9, -1e9]; for (const c of list) for (const q of c.p) box = [Math.min(box[0], q[0]), Math.min(box[1], q[1]), Math.max(box[2], q[0]), Math.max(box[3], q[1])]; const size = Math.max(box[2] - box[0], box[3] - box[1], 1);
  tell(0.6, mode === 'engineer' ? 'Making straight lines and circles…' : 'Making smooth curves…');
  const soft = (c, small) => curves(c.p, c.closed, pen, Math.max(0.7, pen * 0.22), (mode === 'art' ? { keep: 0.5, more: 1.6, most: 5 }[calm] : 0.5) * pen, small === true).map((b) => ({ curve: b }));
  if (mode === 'art') return { shapes: list.filter((c) => span(c.p) > pen * 1.5).flatMap(soft), border, pen };
  // letters and other small marks keep their hand-drawn form, on a layer of their own
  const groups = new Map(); for (const c of list) { const g = groups.get(c.group) || [1e9, 1e9, -1e9, -1e9]; for (const q of c.p) { g[0] = Math.min(g[0], q[0]); g[1] = Math.min(g[1], q[1]); g[2] = Math.max(g[2], q[0]); g[3] = Math.max(g[3], q[1]); } groups.set(c.group, g); }
  const small = (c) => { const g = groups.get(c.group); if (Math.max(g[2] - g[0], g[3] - g[1]) > size * 0.05) return false; const p = c.p, L = span(p); return !(dist(p[0], p.at(-1)) > L * 0.94 && !c.closed && list.filter((o) => o.group === c.group).length === 1) && !(c.closed && (() => { const q = even(p, true, 1), C = fitCircle(sums(q), 0, q.length - 1); return C && offCircle(q, 0, q.length - 1, C)[0] < C.r * 0.12; })()); };
  const marks = list.filter(small), rest = list.filter((c) => !marks.includes(c));
  return { shapes: [...(rest.length ? engineer(rest, pen, size) : []), ...marks.flatMap((c) => soft(c, true)).map((s) => ({ ...s, mark: true }))], border, pen };
}

/* ---------- results: real size, y up, ready for the drawing or SVG ---------- */
export function place(shapes, width) { // the widest side of the drawing becomes `width`
  let b = [1e18, 1e18, -1e18, -1e18]; const put = ([x, y]) => { b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; };
  for (const s of shapes) { if (s.line) s.line.forEach(put); if (s.arc) s.arc.forEach(put); if (s.circle) { const { c, r } = s.circle; put([c[0] - r, c[1] - r]); put([c[0] + r, c[1] + r]); } for (const c of s.solid || (s.curve ? [s.curve] : [])) for (const z of c) for (const t of [0, 0.25, 0.5, 0.75, 1]) put(bez(z, t)); }
  const k = width / Math.max(b[2] - b[0], b[3] - b[1], 1e-9), T = ([x, y]) => [(x - b[0]) * k, (b[3] - y) * k], each = (c) => c.map((z) => z.map(T));
  return { w: (b[2] - b[0]) * k, h: (b[3] - b[1]) * k, k, shapes: shapes.map((s) => ({ ...s, line: s.line?.map(T), arc: s.arc?.map(T), circle: s.circle && { c: T(s.circle.c), r: s.circle.r * k }, curve: s.curve && each(s.curve), solid: s.solid?.map(each) })) };
}
export function sketchSvg({ w, h, shapes }, unit) {
  const big = Math.max(w, h), pad = big * 0.02, dp = Math.max(0, 5 - Math.floor(Math.log10(big))), f = (x) => +x.toFixed(Math.min(8, dp)) + 0, P = ([x, y]) => `${f(x + pad)} ${f(h - y + pad)}`, C = (c) => `M${P(c[0][0])}${c.map((z) => `C${P(z[1])} ${P(z[2])} ${P(z[3])}`).join('')}`;
  const one = (s) => { if (s.line) return `<path d="M${P(s.line[0])}L${P(s.line[1])}"/>`; if (s.circle) { const [x, y] = P(s.circle.c).split(' '); return `<circle cx="${x}" cy="${y}" r="${f(s.circle.r)}"/>`; } if (s.arc) { const a = round3(s.arc); return a ? `<path d="M${P(s.arc[0])}A${f(a.r)} ${f(a.r)} 0 ${Math.abs(a.s) > PI ? 1 : 0} ${a.s > 0 ? 0 : 1} ${P(s.arc[2])}"/>` : `<path d="M${P(s.arc[0])}L${P(s.arc[2])}"/>`; } if (s.solid) return `<path fill="#000" fill-rule="evenodd" stroke="none" d="${s.solid.map((c) => C(c) + 'Z').join('')}"/>`; return `<path d="${C(s.curve)}"/>`; };
  const W = f(w + 2 * pad), H = f(h + 2 * pad), z = unit ? `width="${W}${unit}" height="${H}${unit}"` : `width="${Math.round(W / big * 1400)}" height="${Math.round(H / big * 1400)}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" ${z} viewBox="0 0 ${W} ${H}" fill="none" stroke="#000" stroke-width="${f(big / 500)}" stroke-linecap="round" stroke-linejoin="round">\n<rect width="100%" height="100%" fill="#fff" stroke="none"/>\n${shapes.map(one).join('\n')}\n</svg>`;
}
export function round3([a, m, b]) { // the circle through three points, and how far it turns from the first to the last
  const D = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1])); if (Math.abs(D) < 1e-9 * (dist(a, b) ** 2 + 1e-12)) return null; const q = (p) => p[0] ** 2 + p[1] ** 2;
  const c = [(q(a) * (m[1] - b[1]) + q(m) * (b[1] - a[1]) + q(b) * (a[1] - m[1])) / D, (q(a) * (b[0] - m[0]) + q(m) * (a[0] - b[0]) + q(b) * (m[0] - a[0])) / D], t = (p) => Math.atan2(p[1] - c[1], p[0] - c[0]), up = (x) => ((x % (2 * PI)) + 2 * PI) % (2 * PI); const s = up(t(b) - t(a)), s1 = up(t(m) - t(a)); return { c, r: dist(a, c), a: t(a), b: t(b), s: s1 <= s ? s : s - 2 * PI };
}
