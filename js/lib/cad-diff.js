// Compares two drawings, object by object, and says in words what happened to each one.
import { flatten } from './cad.js';

const KIND = { Line: 'Line', Circle: 'Circle', Arc: 'Arc', Ellipse: 'Ellipse', LwPolyline: 'Polyline', Polyline2D: 'Polyline', Polyline3D: 'Polyline', Spline: 'Curve', TextEntity: 'Text', MText: 'Text', AttributeDefinition: 'Text', Insert: 'Block', TableEntity: 'Table', Hatch: 'Hatch', Solid: 'Filled shape', Face3D: 'Face', Point: 'Point', Leader: 'Leader', MultiLeader: 'Leader', MLine: 'Multiline', Wipeout: 'Wipeout' };
const UNIT = { 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm', 7: 'km', 10: 'yd', 14: 'dm' };
const num = (x) => String(+x.toFixed(Math.abs(x) >= 100 ? 1 : 3));

function things(doc) {
  const parts = [], flat = flatten(doc, { parts });
  return { flat, list: parts.map((p) => {
    const items = flat.items.slice(p.from, p.to), box = [Infinity, Infinity, -Infinity, -Infinity];
    const grow = (x, y) => { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); };
    let long = 0;
    for (const i of items) {
      if (i.text) { grow(i.m[4], i.m[5]); continue; }
      for (const s of i.subs) for (let k = 0; k < s.length; k += 2) { grow(s[k], s[k + 1]); if (k) long += Math.hypot(s[k] - s[k - 2], s[k + 1] - s[k - 1]); }
      if (i.closed) for (const s of i.subs) long += Math.hypot(s[0] - s[s.length - 2], s[1] - s[s.length - 1]);
    }
    const kind = /^Dimension/.test(p.type) ? 'Dimension' : KIND[p.type] || 'Object';
    return { kind, name: p.name, handle: p.handle, layer: p.layer, items, box, long, text: items.filter((i) => i.text).map((i) => i.text).join(' ') };
  }).filter((t) => t.items.length) };
}

const styleOf = (i) => [i.layer, i.fill || i.stroke, i.w, i.dash?.map((d) => d.toPrecision(4))].join('|');
function shape(i, tol, dx, dy) { // the same shape in the same place always gives the same words
  const q = (v) => Math.round(v / tol + 0.3137);
  if (i.text) return `t${i.text}|${i.ax}|${i.m.slice(0, 4).map(q)}|${q(i.m[4] - dx)},${q(i.m[5] - dy)}`;
  let subs = i.subs.map((s) => { const o = []; for (let k = 0; k < s.length; k += 2) o.push(`${q(s[k] - dx)},${q(s[k + 1] - dy)}`); return o; });
  if (!i.closed && subs.length === 1) { const s = subs[0]; if (s[0] > s[s.length - 1]) subs = [s.reverse()]; } // a line drawn the other way round is the same line
  return `${i.closed ? 'c' : 'o'}${i.fill ? 'f' : ''}${i.wide ? q(i.wide) : ''}|${subs.map((s) => s.join(' ')).join(';')}`;
}

export function compareDrawings(docA, docB) {
  const A = things(docA), B = things(docB), notes = [];
  const size = Math.max(...[A, B].flatMap(({ flat: { box: b } }) => [b[2] - b[0], b[3] - b[1]])) || 1, tol = size * 1.0371e-6;
  const ua = docA.header.insUnits, ub = docB.header.insUnits, unit = UNIT[ub] ? ` ${UNIT[ub]}` : '';
  if (UNIT[ua] && UNIT[ub] && ua !== ub) notes.push(`The old drawing is in ${UNIT[ua]} and the new one is in ${UNIT[ub]}.`);
  const sign = (t, dx = 0, dy = 0) => { t.place = t.items.map((i) => shape(i, tol, dx, dy)).join('\n'); };
  for (const t of [...A.list, ...B.list]) { t.style = t.items.map(styleOf).join('\n'); t.own = t.items.map((i) => shape(i, tol, t.box[0], t.box[1])).join('\n'); sign(t); }

  // The whole drawing may sit somewhere else. Find the shift that most objects agree on.
  let shift = [0, 0]; const less = Math.min(A.list.length, B.list.length);
  const at = new Set(A.list.map((t) => t.place)), still = B.list.filter((t) => at.has(t.place)).length;
  if (less > 3 && still < less / 2) {
    const once = (l) => { const m = new Map(); for (const t of l) m.set(t.own, m.has(t.own) ? null : t); return m; }, ma = once(A.list), votes = new Map();
    for (const [k, t] of once(B.list)) { const o = t && ma.get(k); if (!o) continue; const d = [t.box[0] - o.box[0], t.box[1] - o.box[1]], key = d.map((v) => Math.round(v / (tol * 50))).join(); const e = votes.get(key); if (e) e.n++; else votes.set(key, { n: 1, d }); }
    const best = [...votes.values()].sort((x, y) => y.n - x.n)[0];
    if (best && best.n >= 3 && best.n > still && best.n >= less * 0.3) { shift = best.d; B.list.forEach((t) => sign(t, ...shift)); notes.push(`The whole drawing was moved by ${num(shift[0])}, ${num(shift[1])}${unit}. The two were lined up first, so this is not counted as a change.`); }
  }
  const near = (x, y, k = 3) => Math.abs(x - y) <= tol * k;

  const pairs = [], leftA = new Set(A.list), leftB = new Set(B.list);
  const take = (a, b, same) => { leftA.delete(a); leftB.delete(b); pairs.push([a, b, same]); };
  const match = (key, pick, same) => { // pairs up objects that share a key
    const m = new Map(); for (const a of leftA) { const k = key(a, 0); if (k === null) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(a); }
    for (const b of [...leftB]) { const k = key(b, 1), l = k !== null && m.get(k); if (!l?.length) continue; const n = pick(l, b); if (n >= 0) take(l.splice(n, 1)[0], b, same); }
  };
  match((t) => `${t.kind}\n${t.place}\n${t.style}`, (l, b) => Math.max(0, l.findIndex((a) => a.handle === b.handle)), true);
  const trust = pairs.length > 2 && pairs.filter(([a, b]) => a.handle && a.handle === b.handle).length > pairs.length / 2; // does each object keep its number in both files?
  match((t) => `${t.kind}\n${t.place}`, () => 0);
  if (trust) match((t) => (t.handle ? `${t.kind} ${t.handle}` : null), () => 0);
  const mid = (t, k) => { const s = k ? shift : [0, 0]; return [(t.box[0] + t.box[2]) / 2 - s[0], (t.box[1] + t.box[3]) / 2 - s[1]]; };
  const closest = (l, b) => { const m = mid(b, 1); let n = 0, d = Infinity; l.forEach((a, i) => { const q = mid(a, 0), e = Math.hypot(q[0] - m[0], q[1] - m[1]); if (e < d) { d = e; n = i; } }); return n; };
  match((t) => `${t.kind}\n${t.own}\n${t.style}`, closest); // moved
  const rest = (kind, test) => { if (leftA.size * leftB.size > 4e6) return; for (const b of [...leftB]) if (b.kind === kind) for (const a of leftA) if (a.kind === kind && test(a, b)) { take(a, b); break; } };
  rest('Text', (a, b) => { const h = Math.hypot(a.items[0].m[2], a.items[0].m[3]), d = Math.hypot(b.items[0].m[4] - shift[0] - a.items[0].m[4], b.items[0].m[5] - shift[1] - a.items[0].m[5]); return d < h * 0.6; });
  const ends = (t, k) => { const s = t.items[0].subs?.[0]; return s?.length === 4 ? [[s[0], s[1]], [s[2], s[3]]].map((p) => (k ? [p[0] - shift[0], p[1] - shift[1]] : p)) : null; };
  rest('Line', (a, b) => { // the same line, made longer or shorter
    const p = ends(a, 0), q = ends(b, 1); if (!p || !q || !a.long || !b.long) return false;
    for (const i of [0, 1]) for (const j of [0, 1]) if (near(p[i][0], q[j][0]) && near(p[i][1], q[j][1])) { const u = [p[1 - i][0] - p[i][0], p[1 - i][1] - p[i][1]], v = [q[1 - j][0] - q[j][0], q[1 - j][1] - q[j][1]], c = (u[0] * v[0] + u[1] * v[1]) / a.long / b.long; if (c > 0.99999) return true; }
    return false;
  });
  for (const k of ['Circle', 'Arc', 'Ellipse', 'Polyline', 'Hatch']) rest(k, (a, b) => { const p = mid(a, 0), q = mid(b, 1); return near(p[0], q[0]) && near(p[1], q[1]); });
  const bag = (t) => (t.bag ||= new Set(t.place.split('\n')));
  for (const k of ['Block', 'Dimension', 'Table', 'Polyline', 'Hatch']) rest(k, (a, b) => { if (a.name !== b.name) return false; if (k === 'Polyline') { const s = a.items[0].subs?.[0], r = b.items[0].subs?.[0]; if (!s || !r) return false; const pts = new Set(); for (let i = 0; i < s.length; i += 2) pts.add(`${Math.round(s[i] / tol / 4)},${Math.round(s[i + 1] / tol / 4)}`); let n = 0; for (let i = 0; i < r.length; i += 2) if (pts.has(`${Math.round((r[i] - shift[0]) / tol / 4)},${Math.round((r[i + 1] - shift[1]) / tol / 4)}`)) n++; return n * 2 >= Math.max(s.length, r.length) / 2; } const x = bag(a), y = bag(b); let n = 0; for (const s of y) if (x.has(s)) n++; return n >= Math.max(1, Math.min(x.size, y.size) * 0.3); });

  // Everything is drawn on one sheet: x to the right, y down, starting at 0.
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [f, s] of [[A.flat.box, [0, 0]], [B.flat.box, shift]]) { box[0] = Math.min(box[0], f[0] - s[0]); box[1] = Math.min(box[1], f[1] - s[1]); box[2] = Math.max(box[2], f[2] - s[0]); box[3] = Math.max(box[3], f[3] - s[1]); }
  const items = [], changes = [];
  const put = (i, state, moved, n) => {
    const x0 = box[0] + (moved ? shift[0] : 0), y1 = box[3] + (moved ? shift[1] : 0), o = { state, n };
    if (i.text) { const [a, b, c, d, e, f] = i.m; o.text = i.text; o.ax = i.ax; o.m = [a, -b, -c, d, e - x0, y1 - f]; } else { if (i.fill && i.fill.every((v) => v === 255)) return; o.subs = i.subs.map((s) => s.map((v, k) => (k % 2 ? y1 - v : v - x0))); o.closed = i.closed; o.fill = !!i.fill; o.wide = i.wide || 0; }
    items.push(o);
  };
  const what = (t) => t.kind === 'Text' ? `Text “${t.text.slice(0, 80)}”` : t.kind === 'Block' && t.name ? `Block “${t.name}”` : t.kind === 'Dimension' && t.text ? `Dimension ${t.text.slice(0, 40)}` : t.kind;
  const measure = (t) => (t.kind === 'Circle' ? ['radius', (t.box[2] - t.box[0]) / 2] : /^(Line|Arc|Polyline|Curve)$/.test(t.kind) ? ['length', t.long] : null);
  const about = (t) => { const m = measure(t); return `${m ? `, ${m[0]} ${num(m[1])}${unit}` : ''}, layer ${t.layer}`; };
  const area = (n) => { const b = [Infinity, Infinity, -Infinity, -Infinity], g = (x, y) => { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); };
    for (let k = items.length - 1; k >= 0 && items[k].n === n; k--) { const i = items[k]; if (i.text) { const long = i.text.length * 0.75; for (const [x, y] of [[-i.ax * long, 0], [(1 - i.ax) * long, 1]]) g(i.m[4] + i.m[0] * x + i.m[2] * y, i.m[5] + i.m[1] * x + i.m[3] * y); } else for (const s of i.subs) for (let j = 0; j < s.length; j += 2) g(s[j], s[j + 1]); }
    return b; };
  const report = (type, text) => { const b = area(changes.length); if (b[0] <= b[2]) changes.push({ type, text, box: b }); };
  const later = [];
  for (const [a, b, same] of pairs) if (same) a.items.forEach((i) => put(i, 'same')); else later.push([a, b]);
  for (const a of A.list) if (leftA.has(a)) { a.items.forEach((i) => put(i, 'old', false, changes.length)); report('old', what(a) + about(a)); }
  for (const b of B.list) if (leftB.has(b)) { b.items.forEach((i) => put(i, 'new', true, changes.length)); report('new', what(b) + about(b)); }
  for (const [a, b] of later) {
    const says = [], n = changes.length, dx = b.box[0] - a.box[0] - shift[0], dy = b.box[1] - a.box[1] - shift[1];
    if (a.text !== b.text) says.push(`text was “${a.text.slice(0, 80)}”, now “${b.text.slice(0, 80)}”`);
    if (a.own === b.own && !(near(dx, 0) && near(dy, 0))) says.push(`moved by ${num(dx)}, ${num(dy)}${unit}`);
    const p = measure(a), q = measure(b); if (p && Math.abs(p[1] - q[1]) > tol * 8) says.push(`${p[0]} was ${num(p[1])}, now ${num(q[1])}${unit}`);
    const mixed = new Set(b.items.map((i) => i.layer)).size > 1;
    if (a.layer !== b.layer) says.push(`layer was ${a.layer}, now ${b.layer}`);
    else if (a.style !== b.style && a.place === b.place) says.push(mixed ? 'colour, layer or line style changed' : 'colour or line style changed');
    if (!says.length) says.push('shape changed');
    // inside a block, only the parts that differ are marked
    const pool = new Map(); for (const i of a.items) { const k = `${shape(i, tol, 0, 0)}\n${styleOf(i)}`; if (!pool.has(k)) pool.set(k, []); pool.get(k).push(i); }
    const fresh = b.items.filter((i) => { const k = `${shape(i, tol, ...shift)}\n${styleOf(i)}`, l = pool.get(k); if (l?.length) { put(l.pop(), 'same'); return false; } return true; });
    if (a.place === b.place) fresh.forEach((i) => put(i, 'edit', true, n)); else { [...pool.values()].flat().forEach((i) => put(i, 'old', false, n)); fresh.forEach((i) => put(i, 'new', true, n)); }
    report('edit', `${a.text !== b.text && a.kind === 'Text' ? 'Text' : what(b)}: ${says.join('; ')}`);
  }

  const layers = (d) => new Map([...d.layers].map((l) => [l.name, l.isOn && !(l.layerFlags & 1)])), la = layers(docA), lb = layers(docB);
  for (const [n] of la) if (!lb.has(n)) notes.push(`Layer “${n}” was removed.`);
  for (const [n, on] of lb) if (!la.has(n)) notes.push(`Layer “${n}” was added.`); else if (la.get(n) !== on) notes.push(`Layer “${n}” was switched ${on ? 'on' : 'off'}.`);
  return { items, changes, notes, width: box[2] - box[0], height: box[3] - box[1], missing: { ...A.flat.missing, ...B.flat.missing }, cut: A.flat.cut || B.flat.cut, paper: A.flat.paper || B.flat.paper };
}
