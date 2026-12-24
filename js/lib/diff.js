// Finds what changed between two lists: lines of text, words, table rows, or pages. No browser needed.

// diff(['a','b'], ['a','c']) -> [['=', 0, 0], ['-', 1, -1], ['+', -1, 1]]
export function diff(A, B) {
  const ids = new Map(), id = (s) => { let n = ids.get(s); if (n === undefined) ids.set(s, n = ids.size); return n; };
  const a = A.map(id), b = B.map(id), out = [];
  const cut = (i, j) => { for (const k of i) out.push(['-', k, -1]); for (const k of j) out.push(['+', -1, k]); };
  const span = (x, y) => Array.from({ length: y - x }, (_, i) => x + i);
  function go(a0, a1, b0, b1) {
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) out.push(['=', a0++, b0++]);
    let tail = 0; while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) { a1--; b1--; tail++; }
    const n = a1 - a0, m = b1 - b0;
    if (!n || !m) cut(span(a0, a1), span(b0, b1));
    else if (n * m <= 1e6) table(a0, a1, b0, b1);
    else { // big: hold on to lines that appear exactly once in both, and compare what lies between them
      const hold = anchors(a0, a1, b0, b1);
      if (!hold.length) cut(span(a0, a1), span(b0, b1));
      else { let x = a0, y = b0; for (const [i, j] of hold) { go(x, i, y, j); out.push(['=', i, j]); x = i + 1; y = j + 1; } go(x, a1, y, b1); }
    }
    for (let k = 0; k < tail; k++) out.push(['=', a1 + k, b1 + k]);
  }
  function table(a0, a1, b0, b1) { // longest common subsequence
    const n = a1 - a0, m = b1 - b0, w = m + 1, t = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = a[a0 + i] === b[b0 + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[a0 + i] === b[b0 + j]) out.push(['=', a0 + i++, b0 + j++]);
      else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) out.push(['-', a0 + i++, -1]); else out.push(['+', -1, b0 + j++]);
    }
    cut(span(a0 + i, a1), span(b0 + j, b1));
  }
  function anchors(a0, a1, b0, b1) {
    const seen = new Map();
    for (let i = a0; i < a1; i++) { const e = seen.get(a[i]); if (e) e[0] = -1; else seen.set(a[i], [i, -1]); }
    for (let j = b0; j < b1; j++) { const e = seen.get(b[j]); if (e) e[1] = e[1] === -1 ? j : -2; }
    const both = [...seen.values()].filter((e) => e[0] >= 0 && e[1] >= 0), piles = [], back = new Array(both.length);
    both.forEach((e, k) => { let lo = 0, hi = piles.length; while (lo < hi) { const q = (lo + hi) >> 1; if (both[piles[q]][1] < e[1]) lo = q + 1; else hi = q; } back[k] = lo ? piles[lo - 1] : -1; piles[lo] = k; });
    const run = []; for (let k = piles.length ? piles[piles.length - 1] : -1; k >= 0; k = back[k]) run.push(both[k]); return run.reverse();
  }
  go(0, a.length, 0, b.length);
  return out;
}

// Groups the result: [{same: [[i, j]...]}, {old: [i...], new: [j...]}, ...]
export function hunks(ops) {
  const out = []; let cur = null;
  for (const [op, i, j] of ops) {
    if (op === '=') { if (!cur?.same) out.push(cur = { same: [] }); cur.same.push([i, j]); continue; }
    if (!cur || cur.same) out.push(cur = { old: [], new: [] });
    if (op === '-') cur.old.push(i); else cur.new.push(j);
  }
  return out;
}

// Lines up two short lists in order, so that the pairs are as alike as possible. score(x, y) is 0 to 1; under `least` they are not a pair.
export function pairUp(xs, ys, score, least = 0.4) {
  const n = xs.length, m = ys.length;
  if (n * m > 40000) return Array.from({ length: Math.max(n, m) }, (_, i) => [xs[i] ?? -1, ys[i] ?? -1]);
  const w = m + 1, t = new Float64Array((n + 1) * w), s = new Float64Array(n * m);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    const v = score(xs[i], ys[j]); s[i * m + j] = v >= least ? v : 0;
    t[i * w + j] = Math.max(t[(i + 1) * w + j], t[i * w + j + 1], s[i * m + j] ? s[i * m + j] + t[(i + 1) * w + j + 1] : 0);
  }
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) {
    const v = s[i * m + j];
    if (v && t[i * w + j] === v + t[(i + 1) * w + j + 1]) out.push([xs[i++], ys[j++]]);
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) out.push([xs[i++], -1]); else out.push([-1, ys[j++]]);
  }
  while (i < n) out.push([xs[i++], -1]); while (j < m) out.push([-1, ys[j++]]);
  return out;
}

const pieces = (s) => s.match(/[\p{L}\p{M}\p{N}_]+|\s+|[^\p{L}\p{M}\p{N}_\s]/gu) || [];
// Marks the changed words of two lines: [[[text, changed]...] for the old line, the same for the new line]
export function words(a, b) {
  const x = pieces(a), y = pieces(b); if (x.length * y.length > 1e6) return [[[a, true]], [[b, true]]];
  const side = [[], []], add = (k, t, c) => { const l = side[k][side[k].length - 1]; if (l && l[1] === c) l[0] += t; else side[k].push([t, c]); };
  for (const h of hunks(diff(x, y))) {
    // one space kept between two changed words only makes the marks harder to read
    if (h.same) { const t = h.same.map(([i]) => x[i]).join(''), c = !t.trim() && side[0].length > 0 && side[0][side[0].length - 1][1] && side[1][side[1].length - 1]?.[1]; add(0, t, !!c); add(1, t, !!c); } else { if (h.old.length) add(0, h.old.map((i) => x[i]).join(''), true); if (h.new.length) add(1, h.new.map((j) => y[j]).join(''), true); }
  }
  return side;
}
export function alike(a, b) { // 0 = nothing in common, 1 = the same words
  if (a === b) return 1; const x = pieces(a).filter((t) => t.trim()), y = pieces(b).filter((t) => t.trim()); if (!x.length || !y.length) return 0;
  const n = new Map(); for (const t of x) n.set(t, (n.get(t) || 0) + 1);
  let both = 0; for (const t of y) { const k = n.get(t); if (k) { both++; n.set(t, k - 1); } }
  return 2 * both / (x.length + y.length);
}

// Compares two texts line by line. Returns blocks: {same: [[i, j]]} or {pairs: [[i, j]]} where -1 means "no line on that side".
export function diffLines(a, b, { spaces = false } = {}) {
  const key = spaces ? (s) => s.replace(/\s+/g, ' ').trim() : (s) => s;
  return hunks(diff(a.map(key), b.map(key))).map((h) => (h.same ? h : { pairs: pairUp(h.old, h.new, (i, j) => alike(a[i], b[j])) }));
}
export const toLines = (t) => { const l = t.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/); if (l[l.length - 1] === '') l.pop(); return l; };

// Compares two tables. cols pairs up the columns, blocks pairs up the rows.
export function diffTable(A, B) {
  const wide = (t) => t.reduce((n, r) => Math.max(n, r.length), 0), na = wide(A), nb = wide(B), str = (v) => (v === null || v === undefined ? '' : String(v));
  const head = (t, n) => Array.from({ length: n }, (_, i) => str(t[0]?.[i])), ha = head(A, na), hb = head(B, nb), all = Math.max(na, nb);
  let cols = [];
  const ops = diff(ha, hb), kept = ops.filter(([o, i]) => o === '=' && ha[i]).length;
  if (na === nb && kept < 1 || kept < Math.min(na, nb) / 2) cols = Array.from({ length: all }, (_, i) => [i < na ? i : -1, i < nb ? i : -1]); // the first row is no help
  else for (const h of hunks(ops)) { if (h.same) cols.push(...h.same); else if (h.old.length === h.new.length) h.old.forEach((i, k) => cols.push([i, h.new[k]])); else { h.old.forEach((i) => cols.push([i, -1])); h.new.forEach((j) => cols.push([-1, j])); } }
  const both = cols.filter(([i, j]) => i >= 0 && j >= 0), ka = A.map((r) => both.map(([i]) => str(r[i]))), kb = B.map((r) => both.map(([, j]) => str(r[j])));
  const near = (i, j) => { let n = 0, f = 0; both.forEach((_, k) => { const x = ka[i][k], y = kb[j][k]; if (x || y) { f++; if (x === y) n++; } }); const id = ka[i][0] && ka[i][0] === kb[j][0] ? 0.4 : 0; return f ? Math.min(1, n / f + id) : 0; };
  const blocks = hunks(diff(ka.map((r) => JSON.stringify(r)), kb.map((r) => JSON.stringify(r)))).map((h) => (h.same ? h : { pairs: pairUp(h.old, h.new, near, 0.34) }));
  return { cols, blocks, at: (t, r, c) => str((t ? B : A)[r]?.[c]) };
}
