// Reads CAD drawings and turns them into a flat list of lines and text, seen from above, ready for SVG or PDF.
import * as A from '../../vendor/acad-ts/acad-ts.mjs';
import { round3 } from './sketch.js';

const CAP = 0.716; // height of a capital letter compared with the font size
const MM = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 7: 1e6, 10: 914.4, 14: 100 };
export const RELEASES = { 2018: 'AC1032', 2013: 'AC1027', 2010: 'AC1024', 2004: 'AC1018', 2000: 'AC1015' };

export function read(buffer, kind) {
  const bytes = new Uint8Array(buffer), start = new TextDecoder('latin1').decode(bytes.subarray(0, 22));
  const off = []; // layers that are switched off are stored in DXF with a negative colour
  const listen = (_, e) => { const m = /^Wrong index (\d+) for layer (.*)$/.exec(e.message); if (m && +m[1] > 65280) off.push([m[2], 65536 - m[1]]); };
  let doc;
  if (kind === 'dwg' && !/^AC\d{4}/.test(start)) throw new Error('This is not a working DWG file. It may be damaged or have the wrong file ending.');
  if (/^AC(10[01][0-8]|[1-9]\.)/.test(start) && start < 'AC1009') throw new Error('This drawing was saved by a very old AutoCAD (before release 11). Open it in a CAD program and save it as a newer version first.');
  try { doc = kind === 'dwg' ? A.DwgReader.readFromStream(buffer, listen) : A.DxfReader.readFromStream(bytes, listen); } catch (e) {
    console.warn(e); throw new Error('This drawing could not be opened. It may be damaged, locked with a password, or use a feature this site does not know.');
  }
  for (const [name, colour] of off) for (const l of doc.layers) if (l.name === name) { l.color = new A.Color(colour); l.isOn = false; }
  return doc;
}

export function write(doc, kind, release, note = () => {}) {
  doc.header.version = A.ACadVersion[RELEASES[release]];
  const lost = {}, listen = (_, e) => { const m = /not implemented[^A-Z]*([A-Z]\w+)/i.exec(e.message); if (m && !/Style$/.test(m[1])) lost[m[1]] = 1; };
  let bytes;
  if (kind === 'dwg') { const o = A.DwgWriter.writeToBuffer(doc, undefined, listen); bytes = new Uint8Array(o.buffer ?? o, o.byteOffset ?? 0, o.byteLength); } else {
    const parts = [], enc = new TextEncoder();
    if (doc.header.version < A.ACadVersion.AC1021) doc.header.codePage ||= 'ANSI_1252';
    // Older DXF versions have no UTF-8, so letters outside plain ASCII are written as \U+XXXX, which CAD programs understand.
    const old = doc.header.version < A.ACadVersion.AC1021;
    A.DxfWriter.writeToStream({ write: (s) => parts.push(old ? s.replace(/[^\x00-\x7f]/g, (c) => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')) : s) }, doc, false, undefined, listen);
    bytes = enc.encode(parts.join(''));
  }
  if (Object.keys(lost).length) note(`Some items could not be saved: ${Object.keys(lost).join(', ')}.`);
  return bytes;
}

/* ---------- small 3D maths: a transform is [xAxis, yAxis, zAxis, origin] ---------- */
const I = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]];
const v3 = (p) => [p.x || 0, p.y || 0, p.z || 0];
const dir = (m, [x, y, z]) => [0, 1, 2].map((i) => m[0][i] * x + m[1][i] * y + m[2][i] * z);
const pt = (m, p) => { const d = dir(m, p); return [d[0] + m[3][0], d[1] + m[3][1], d[2] + m[3][2]]; };
const mul = (a, b) => [dir(a, b[0]), dir(a, b[1]), dir(a, b[2]), pt(a, b[3])];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
function ocs(m, n) { // the "arbitrary axis" rule for flat shapes that face another way
  if (!n || (Math.abs(n.x) < 1e-9 && Math.abs(n.y) < 1e-9 && n.z >= 0)) return m;
  const z = unit(v3(n)), x = unit(Math.abs(z[0]) < 1 / 64 && Math.abs(z[1]) < 1 / 64 ? cross([0, 1, 0], z) : cross([0, 0, 1], z));
  return mul(m, [x, cross(z, x), z, [0, 0, 0]]);
}

const STEP = Math.PI / 45;
const arc = (cx, cy, r, a, b, z = 0) => { const n = Math.max(2, Math.ceil(Math.abs(b - a) / STEP)); return Array.from({ length: n + 1 }, (_, i) => { const t = a + (b - a) * i / n; return [cx + r * Math.cos(t), cy + r * Math.sin(t), z]; }); };
function bulgy(vs, closed, z) { // vs: [x, y, bulge]
  const out = [];
  vs.forEach(([x, y, k], i) => {
    out.push([x, y, z]); const q = vs[i + 1] || (closed ? vs[0] : null);
    if (!k || !q) return;
    const dx = q[0] - x, dy = q[1] - y, c = Math.hypot(dx, dy); if (!c) return;
    const h = (1 - k * k) / (4 * k), cx = (x + q[0]) / 2 - dy * h, cy = (y + q[1]) / 2 + dx * h, a = Math.atan2(y - cy, x - cx);
    out.push(...arc(cx, cy, Math.hypot(x - cx, y - cy), a, a + 4 * Math.atan(k), z).slice(1, -1));
  });
  return out;
}
function through(p) { // a smooth curve through the given points (natural cubic spline)
  const n = p.length - 1; if (n < 2) return p;
  const h = p.slice(1).map((q, i) => Math.hypot(...q.map((x, j) => x - p[i][j])) || 1e-9), M = p.map(() => [0, 0, 0]), c = [0], d = [[0, 0, 0]];
  for (let i = 1; i < n; i++) { const w = 2 * (h[i - 1] + h[i]) - h[i - 1] * c[i - 1]; c[i] = h[i] / w; d[i] = [0, 1, 2].map((j) => (6 * ((p[i + 1][j] - p[i][j]) / h[i] - (p[i][j] - p[i - 1][j]) / h[i - 1]) - h[i - 1] * d[i - 1][j]) / w); }
  for (let i = n - 1; i > 0; i--) M[i] = d[i].map((x, j) => x - c[i] * M[i + 1][j]);
  const out = [p[0]];
  for (let i = 0; i < n; i++) for (let k = 1; k <= 16; k++) { const t = k / 16, u = 1 - t; out.push([0, 1, 2].map((j) => u * p[i][j] + t * p[i + 1][j] + h[i] ** 2 / 6 * ((u ** 3 - u) * M[i][j] + (t ** 3 - t) * M[i + 1][j]))); }
  return out;
}
// Drops points that would not be visible, so files stay small. s is [x, y, x, y, ...].
function thin(s, tol) {
  const n = s.length / 2; if (n < 5) return s;
  const keep = new Uint8Array(n), todo = [[0, n - 1]]; keep[0] = keep[n - 1] = 1;
  while (todo.length) {
    const [a, b] = todo.pop(), ax = s[2 * a], ay = s[2 * a + 1], dx = s[2 * b] - ax, dy = s[2 * b + 1] - ay, L = dx * dx + dy * dy; let far = tol * tol, at = 0;
    for (let i = a + 1; i < b; i++) { const x = s[2 * i] - ax, y = s[2 * i + 1] - ay, t = L ? Math.max(0, Math.min(1, (x * dx + y * dy) / L)) : 0, e = (x - t * dx) ** 2 + (y - t * dy) ** 2; if (e > far) { far = e; at = i; } }
    if (at) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return s.filter((_, i) => keep[i >> 1]);
}
const special = (s) => s.replace(/%%c/gi, '⌀').replace(/%%d/gi, '°').replace(/%%p/gi, '±').replace(/%%[uok]/gi, '').replace(/%%(\d{3})/g, (_, n) => String.fromCharCode(n)).replace(/%%%/g, '%').replace(/\\U\+([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));

// parts: an empty list to fill with what each object in the drawing became (used to compare drawings). Curves then keep all their points.
export function flatten(doc, { black = false, parts } = {}) {
  const items = [], missing = {}; let box = [Infinity, Infinity, -Infinity, -Infinity], budget = 3e6;
  const grow = (x, y) => { if (!Number.isFinite(x + y)) return; if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y; };

  function style(e, ctx) {
    const onZero = ctx.layer && (!e.layer || e.layer.name === '0'), layer = onZero ? ctx.layer : e.layer;
    let c = e.color, rgb;
    if (c?.isByBlock) rgb = ctx.rgb; else { if (!c || c.isByLayer) c = layer?.color; rgb = c ? (!c.isTrueColor && c.index === 7 ? [0, 0, 0] : c.getRgb()) : [0, 0, 0]; }
    if (black || !rgb || rgb.length < 3 || (rgb[0] > 250 && rgb[1] > 250 && rgb[2] > 250)) rgb = [0, 0, 0];
    let w = e.lineWeight; if (w === -2) w = ctx.w; else if (w === undefined || w === -1) w = layer?.lineWeight;
    let lt = e.lineType; if (/^byblock$/i.test(lt?.name)) lt = ctx.lt; else if (!lt || /^bylayer$/i.test(lt.name)) lt = layer?.lineType;
    return { layer, rgb: [...rgb], w: w > 0 ? w / 100 : 0, lt, lts: (e.lineTypeScale || 1) * (doc.header.lineTypeScale || 1) };
  }
  const hidden = (l) => l && (!l.isOn || (l.layerFlags & 1) || l.plotFlag === false || /^defpoints$/i.test(l.name));

  function path(m, lists, st, { fill, closed, wipe, plain } = {}) {
    const subs = [];
    for (const list of lists) {
      if (list.length < 1 || (budget -= list.length) < 0) continue;
      const q = list.map((p) => pt(m, p)); if (q.some((p) => !Number.isFinite(p[0] + p[1]))) continue;
      q.forEach((p) => grow(p[0], p[1])); subs.push(q.flatMap((p) => [p[0], p[1]]));
    }
    if (!subs.length) return;
    let dash = null;
    if (!fill && !plain && st.lt?.segments?.length) {
      const k = st.lts * Math.hypot(...m[0]); dash = st.lt.segments.map((s) => Math.abs(s.length) * k);
      if (dash.length % 2) dash.push(0); if (!(dash.reduce((a, b) => a + b, 0) > 0)) dash = null;
    }
    items.push({ subs, closed: !!closed, fill: wipe ? [255, 255, 255] : fill ? st.rgb : null, stroke: fill ? null : st.rgb, w: st.w, dash, layer: st.layer?.name || '0' });
  }
  // m2 places the text: its x axis runs along the line, its y axis points up, and 1 is the height of a capital letter
  function text(m, s, h, at, angle, st, { ax = 0, ay = 0, wide = 1, slant = 0 } = {}) {
    s = special(s).replace(/[\x00-\x1f]/g, ' '); if (!s.trim() || !(h > 0)) return;
    const c = Math.cos(angle), n = Math.sin(angle), k = Math.tan(slant || 0);
    const u = dir(m, [c * h * wide, n * h * wide, 0]), v = dir(m, [(c * k - n) * h, (n * k + c) * h, 0]), o = pt(m, at), long = s.length * 0.75;
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) grow(o[0] + u[0] * long * (x - ax) + v[0] * (y - ay), o[1] + u[1] * long * (x - ax) + v[1] * (y - ay));
    items.push({ text: s, m: [u[0], u[1], v[0], v[1], o[0] - v[0] * ay, o[1] - v[1] * ay], ax, fill: st.rgb, layer: st.layer?.name || '0' });
  }
  function mtext(m, e, st) {
    const h = e.height, a = e.attachmentPoint || 1, ax = ((a - 1) % 3) / 2, row = Math.floor((a - 1) / 3), d = e.alignmentPoint || { x: 1, y: 0 }, angle = Math.atan2(d.y, d.x) || 0;
    const max = e.rectangleWidth > 0 ? e.rectangleWidth / (h * 0.8) : Infinity, lines = [];
    for (const l of String(e.plainText ?? '').replace(/\r\n?/g, '\n').split('\n')) {
      let cur = ''; for (const w of l.split(/(?<= )/)) { if (cur && [...(cur + w.trimEnd())].reduce((n, ch) => n + (ch > '\u2e80' ? 1.7 : 1), 0) > max) { lines.push(cur); cur = ''; } cur += w; } lines.push(cur);
    }
    const gap = h * 5 / 3 * (e.lineSpacing || 1), total = h + gap * (lines.length - 1), top = row === 0 ? -h : row === 1 ? total / 2 - h : total - h, o = v3(e.insertPoint);
    lines.forEach((l, i) => { const y = top - i * gap; text(m, l.trimEnd(), h, [o[0] - Math.sin(angle) * y, o[1] + Math.cos(angle) * y, o[2]], angle, st, { ax }); });
  }
  function hatch(m, e, st) {
    const loops = [];
    for (const b of e.paths) {
      let loop = [];
      for (const g of b.edges) {
        let p;
        if (g.type === 0) p = bulgy(g.vertices.map((v) => [v.x, v.y, v.z]), true, 0);
        else if (g.type === 1) p = [[g.start.x, g.start.y, 0], [g.end.x, g.end.y, 0]];
        else if (g.type === 2) { const s = g.counterClockWise ? 1 : -1; let sweep = g.endAngle - g.startAngle; if (sweep <= 0) sweep += 2 * Math.PI; p = arc(g.center.x, g.center.y, g.radius, s * g.startAngle, s * (g.startAngle + sweep)); } else p = g.polygonalVertexes(64).map(v3);
        if (loop.length && p.length) { // edges can be stored back to front
          const z = loop[loop.length - 1], far = (q) => Math.hypot(q[0] - z[0], q[1] - z[1]); if (far(p[p.length - 1]) < far(p[0])) p = [...p].reverse();
        }
        loop = loop.concat(p);
      }
      if (loop.length > 2) loops.push(loop);
    }
    if (!loops.length) return;
    const el = e.elevation || 0; for (const l of loops) for (const p of l) p[2] = el;
    if (e.isSolid || !e.pattern?.lines?.length) { path(m, loops, st, { fill: true, closed: true }); return; }
    const segs = []; let left = 20000;
    for (const L of e.pattern.lines) { // draw each family of pattern lines, cut to the outline
      const dx = Math.cos(L.angle), dy = Math.sin(L.angle), nx = -dy, ny = dx, gap = L.offset.x * nx + L.offset.y * ny, slip = L.offset.x * dx + L.offset.y * dy; if (Math.abs(gap) < 1e-9) continue;
      let lo = Infinity, hi = -Infinity; const at = (p) => [(p[0] - L.basePoint.x) * dx + (p[1] - L.basePoint.y) * dy, (p[0] - L.basePoint.x) * nx + (p[1] - L.basePoint.y) * ny], R = loops.map((l) => l.map(at));
      for (const l of R) for (const p of l) { lo = Math.min(lo, p[1] / gap); hi = Math.max(hi, p[1] / gap); }
      if (hi - lo > 4000) continue;
      const dash = L.dashLengths || [], per = dash.reduce((a, b) => a + Math.abs(b), 0);
      for (let i = Math.ceil(lo); i <= hi && left > 0; i++) {
        const y = i * gap, xs = [];
        for (const l of R) for (let k = 0; k < l.length; k++) { const p = l[k], q = l[(k + 1) % l.length]; if ((p[1] <= y) !== (q[1] <= y)) xs.push(p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const add = (a, b) => { if (left-- > 0) segs.push([a, b].map((x) => [L.basePoint.x + dx * x + nx * y, L.basePoint.y + dy * x + ny * y, el])); };
          if (!(per > 0) || (xs[k + 1] - xs[k]) / per > 2000) { add(xs[k], xs[k + 1]); continue; }
          let s = i * slip + Math.floor((xs[k] - i * slip) / per) * per;
          while (s < xs[k + 1] && left > 0) for (const d of dash) { const f = s + Math.abs(d); if (d >= 0) { const a = Math.max(s, xs[k]), b = Math.min(f, xs[k + 1]); if (b >= a) add(a, b); } s = f; }
        }
      }
    }
    if (segs.length) path(m, segs, st, { plain: true }); else path(m, loops, st, { closed: true, plain: true });
  }
  const spline = (e) => { if (!e.controlPoints.length) return through(e.fitPoints.map(v3)); const n = Math.min(600, Math.max(24, e.controlPoints.length * 10)), r = e.tryPolygonalVertexes(n); return r.success ? r.points.map(v3) : (e.fitPoints.length ? e.fitPoints : e.controlPoints).map(v3); };
  function block(m, b, ctx, depth) { if (b && depth < 12) for (const e of b.entities) one(m, e, ctx, depth + 1); }

  function one(m, e, ctx, depth) {
    try { draw(m, e, ctx, depth); } catch (err) { console.warn(e.objectName, err); missing[e.objectName] = (missing[e.objectName] || 0) + 1; }
  }
  function draw(m, e, ctx, depth) {
    if (e.isInvisible || budget < 0) return;
    const st = style(e, ctx), n = e.constructor.name; if (hidden(e.layer) || hidden(st.layer)) return;
    if (n === 'Line') path(m, [[v3(e.startPoint), v3(e.endPoint)]], st);
    else if (n === 'Circle') path(ocs(m, e.normal), [arc(e.center.x, e.center.y, e.radius, 0, 2 * Math.PI, e.center.z)], st, { closed: true });
    else if (n === 'Arc') { let b = e.endAngle; while (b <= e.startAngle) b += 2 * Math.PI; path(ocs(m, e.normal), [arc(e.center.x, e.center.y, e.radius, e.startAngle, b, e.center.z)], st); } else if (n === 'Ellipse') {
      const c = v3(e.center), u = v3(e.majorAxisEndPoint), w = cross(unit(v3(e.normal)), u).map((x) => x * e.radiusRatio); let b = e.endParameter; while (b <= e.startParameter) b += 2 * Math.PI;
      const k = Math.max(3, Math.ceil((b - e.startParameter) / STEP)); path(m, [Array.from({ length: k + 1 }, (_, i) => { const t = e.startParameter + (b - e.startParameter) * i / k; return c.map((x, j) => x + u[j] * Math.cos(t) + w[j] * Math.sin(t)); })], st);
    } else if (n === 'LwPolyline') { const q = ocs(m, e.normal), wd = e.constantWidth || 0; path(q, [bulgy(e.vertices.map((v) => [v.location.x, v.location.y, v.bulge]), e.isClosed, e.elevation || 0)], wd ? { ...st, wide: wd } : st, { closed: e.isClosed }); if (wd) items[items.length - 1].wide = wd * Math.hypot(...m[0]); } else if (n === 'Polyline2D') path(ocs(m, e.normal), [bulgy([...e.vertices].map((v) => [v.location.x, v.location.y, v.bulge]), e.isClosed, e.elevation || 0)], st, { closed: e.isClosed });
    else if (n === 'Polyline3D') path(m, [[...e.vertices].map((v) => v3(v.location))], st, { closed: e.isClosed });
    else if (n === 'Spline') path(m, [spline(e)], st, { closed: e.isClosed });
    else if (n === 'Solid') path(ocs(m, e.normal), [[e.firstCorner, e.secondCorner, e.fourthCorner, e.thirdCorner].map(v3)], st, { fill: true, closed: true });
    else if (n === 'Face3D') path(m, [[e.firstCorner, e.secondCorner, e.thirdCorner, e.fourthCorner].map(v3)], st, { closed: true });
    else if (n === 'Point') path(m, [[v3(e.location), v3(e.location)]], st, { plain: true });
    else if (n === 'TextEntity' || n === 'AttributeEntity' || (n === 'AttributeDefinition' && !depth)) {
      if (n !== 'TextEntity' && (e.flags & 1)) return;
      const H = e.horizontalAlignment || 0, V = e.verticalAlignment || 0, own = (H || V) && H !== 3 && H !== 5;
      text(ocs(m, e.normal), n === 'AttributeDefinition' ? e.tag : e.value, e.height, v3(own ? e.alignmentPoint : e.insertPoint), e.rotation || 0, st, { ax: own ? (H === 2 ? 1 : H === 1 || H === 4 ? 0.5 : 0) : 0, ay: own ? (V === 3 ? 1 : V === 2 || H === 4 ? 0.5 : 0) : 0, wide: e.widthFactor || 1, slant: e.obliqueAngle });
    } else if (n === 'AttributeDefinition') { /* only a template inside a block */ } else if (n === 'MText') mtext(m, e, st);
    else if (n === 'Hatch') hatch(ocs(m, e.normal), e, st);
    else if (n === 'Insert' || n === 'TableEntity') {
      const b = e.block; if (!b) return;
      const base = v3(b.blockEntity?.basePoint || {}), c = Math.cos(e.rotation || 0), s = Math.sin(e.rotation || 0), o = v3(e.insertPoint), next = { layer: st.layer, rgb: st.rgb, w: e.lineWeight, lt: st.lt };
      for (let i = 0; i < Math.min(500, e.rowCount || 1); i++) for (let j = 0; j < Math.min(500, e.columnCount || 1); j++) {
        const x = j * (e.columnSpacing || 0), y = i * (e.rowSpacing || 0), t = [[c * e.xScale, s * e.xScale, 0], [-s * e.yScale, c * e.yScale, 0], [0, 0, e.zScale || 1], [o[0] + c * x - s * y, o[1] + s * x + c * y, o[2]]];
        block(mul(mul(ocs(m, e.normal), t), [I[0], I[1], I[2], base.map((q) => -q)]), b, next, depth);
      }
      for (const a of e.attributes || []) one(m, a, next, depth + 1);
    } else if (/^Dimension/.test(n)) { if (e.block) block(m, e.block, { layer: st.layer, rgb: st.rgb, w: e.lineWeight, lt: st.lt }, depth); else missing[e.objectName] = (missing[e.objectName] || 0) + 1; } else if (n === 'Leader') path(m, [e.vertices.map(v3)], st);
    else if (n === 'MultiLeader') {
      const d = e.contextData; for (const r of d.leaderRoots || []) for (const l of r.lines) path(m, [[...l.points, r.connectionPoint].map(v3)], st);
      if (d.hasTextContents && d.textLabel) mtext(m, { plainText: new A.MText(d.textLabel).plainText, height: d.textHeight, insertPoint: d.textLocation, attachmentPoint: d.textAlignment === 2 ? 2 : d.textAlignment === 3 ? 3 : 1, rectangleWidth: d.boundaryWidth, alignmentPoint: d.direction }, st);
    } else if (n === 'MLine') {
      const off = (e.style?.elements || []).length || e.vertices[0]?.segments.length || 0;
      for (let i = 0; i < off; i++) path(m, [e.vertices.map((v) => { const k = v.segments[i]?.parameters[0] ?? 0, p = v3(v.position), q = v3(v.miter); return p.map((x, j) => x + q[j] * k); })], st, { closed: !!(e.flags & 2) });
    } else if (n === 'Wipeout') {
      const u = v3(e.uVector), v = v3(e.vVector), o = v3(e.insertPoint); let q = (e.clipBoundaryVertices || []).map((p) => [p.x, p.y]); if (q.length === 2) q = [q[0], [q[1][0], q[0][1]], q[1], [q[0][0], q[1][1]]];
      const high = e.size?.y || 1; if (q.length > 2) path(m, [q.map(([x, y]) => o.map((k, j) => k + u[j] * (x + 0.5) + v[j] * (high - y - 0.5)))], st, { fill: true, closed: true, wipe: true });
    } else if (n === 'PolyfaceMesh' || n === 'PolygonMesh' || n === 'Mesh') {
      const vs = [...e.vertices].map((v) => v3(v.location || v));
      if (n === 'Mesh') path(m, e.faces.map((f) => f.map((i) => vs[i])), st, { closed: true });
      else if (n === 'PolyfaceMesh') path(m, [...e.faces].map((f) => [f.index1, f.index2, f.index3, f.index4].filter(Boolean).map((i) => vs[Math.abs(i) - 1])), st, { closed: true });
      else missing[e.objectName] = (missing[e.objectName] || 0) + 1;
    } else if (!/^(Viewport|Ray|XLine|Seqend)$/.test(n)) missing[e.objectName] = (missing[e.objectName] || 0) + 1;
  }

  const top = { layer: null, rgb: [0, 0, 0], w: 0, lt: null };
  const each = (list) => { for (const e of list) { const from = items.length; one(I, e, top, 0); if (parts && items.length > from) parts.push({ type: e.constructor.name, handle: e.handle, name: e.block?.name || '', layer: e.layer?.name || '0', from, to: items.length }); } };
  each(doc.modelSpace.entities);
  let paper = false;
  if (!items.length && doc.paperSpace) { paper = true; each(doc.paperSpace.entities); }
  if (!items.length) throw new Error('There is nothing to show in this drawing. It may be empty, or all its layers may be switched off.');
  if (box[0] > box[2]) throw new Error('This drawing has no size, so it can’t be shown.');
  const tol = Math.max(box[2] - box[0], box[3] - box[1]) * 1e-5; if (!parts) for (const i of items) if (i.subs) i.subs = i.subs.map((q) => thin(q, tol));
  return { items, box, missing, cut: budget < 0, paper, mm: MM[doc.header.insUnits] || 0 };
}

/* ---------- SVG ---------- */
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hex = (c) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
export function toSvg({ items, box, mm }, { real } = {}) {
  let W = box[2] - box[0], H = box[3] - box[1]; const big = Math.max(W, H) || 1, pad = big * 0.02; W += 2 * pad; H += 2 * pad;
  const x0 = box[0] - pad, y1 = box[3] + pad, dp = Math.min(8, Math.max(0, 5 - Math.floor(Math.log10(big)))), f = (x) => +x.toFixed(dp) + 0, px = big / 1400;
  const out = []; let layer = null;
  for (const i of items) {
    if (i.layer !== layer) { if (layer !== null) out.push('</g>'); layer = i.layer; out.push(`<g data-layer="${esc(layer.replace(/[\x00-\x1f]/g, ''))}">`); }
    if (i.text) { const [a, b, c, d, e, g] = i.m; out.push(`<text transform="matrix(${[a, -b, -c, d].map((x) => +x.toPrecision(6)).join(' ')} ${f(e - x0)} ${f(y1 - g)})" font-size="${(1 / CAP).toFixed(3)}" fill="${hex(i.fill)}"${i.ax ? ` text-anchor="${i.ax === 1 ? 'end' : 'middle'}"` : ''}>${esc(i.text)}</text>`); continue; }
    let d = ''; for (const s of i.subs) { for (let k = 0; k < s.length; k += 2) d += `${k ? 'L' : 'M'}${f(s[k] - x0)} ${f(y1 - s[k + 1])}`; if (i.closed) d += 'Z'; }
    const w = i.wide || px * Math.max(0.8, i.w * 3.4);
    out.push(`<path d="${d}" ${i.fill ? `fill="${hex(i.fill)}" fill-rule="evenodd" stroke="none"` : `stroke="${hex(i.stroke)}" stroke-width="${+w.toPrecision(3)}"${i.dash && i.dash.reduce((a, b) => a + b) > px * 3 ? ` stroke-dasharray="${i.dash.map((x) => +Math.max(x, px).toPrecision(4)).join(' ')}"` : ''}`}/>`);
  }
  out.push('</g>');
  const size = real && mm ? [`${f(W * mm)}mm`, `${f(H * mm)}mm`] : [Math.round(W / big * 1400), Math.round(H / big * 1400)];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size[0]}" height="${size[1]}" viewBox="0 0 ${f(W)} ${f(H)}" fill="none" stroke-linecap="round" stroke-linejoin="round" font-family="Arial, Helvetica, sans-serif">\n<rect width="100%" height="100%" fill="#fff"/>\n${out.join('\n')}\n</svg>\n`;
}

/* ---------- PDF ---------- */
const PAPER = { a4: [210, 297], a3: [297, 420], a2: [420, 594], a1: [594, 841], a0: [841, 1189], letter: [215.9, 279.4], tabloid: [279.4, 431.8] };
export async function toPdf({ items, box }, { paper = 'a4' } = {}) {
  const { PDFDocument, StandardFonts } = await import('../../vendor/pdf-lib/pdf-lib.esm.min.js');
  const k0 = 72 / 25.4, W = box[2] - box[0] || 1e-6, H = box[3] - box[1] || 1e-6; let [pw, ph] = PAPER[paper].map((x) => x * k0); if (W > H) [pw, ph] = [ph, pw];
  const mar = 10 * k0, k = Math.min((pw - 2 * mar) / W, (ph - 2 * mar) / H), ox = (pw - W * k) / 2 - box[0] * k, oy = (ph - H * k) / 2 - box[1] * k;
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), page = doc.addPage([pw, ph]), key = page.node.newFontDictionary('F', font.ref).toString();
  const n = (x) => (+x.toFixed(3) + 0).toString(), col = (c) => c.map((x) => n(x / 255)).join(' '), out = ['1 J 1 j'], pics = new Map(); let last = '';
  const set = (s) => { if (s !== last) { out.push(s); last = s; } };
  for (const i of items) {
    if (i.text) {
      const [a, b, c, d, e, g] = i.m.map((x) => x * k), at = [e + ox, g + oy]; let enc = null, wide;
      const s = i.text.replace(/⌀/g, 'Ø'); try { enc = font.encodeText(s); wide = font.widthOfTextAtSize(s, 1 / CAP); } catch { /* letters Helvetica lacks */ }
      if (enc) { out.push(`BT ${col(i.fill)} rg ${key} ${n(1 / CAP)} Tf ${[a, b, c, d].map((x) => +x.toFixed(5)).join(' ')} ${n(at[0] - a * wide * i.ax)} ${n(at[1] - b * wide * i.ax)} Tm ${enc} Tj ET`); last = ''; continue; }
      const id = i.text + i.fill; if (!pics.has(id)) pics.set(id, await picture(doc, page, i.text, i.fill)); // drawn as a picture, so every script shows correctly
      const p = pics.get(id); if (p) out.push(`q ${[a * p.w, b * p.w, c * p.h, d * p.h].map((x) => +x.toFixed(4)).join(' ')} ${n(at[0] - a * p.w * i.ax - c * p.below)} ${n(at[1] - b * p.w * i.ax - d * p.below)} cm ${p.key} Do Q`);
      continue;
    }
    if (i.fill) set(`${col(i.fill)} rg`); else { const dash = i.dash?.map((x) => x * k); set(`${col(i.stroke)} RG ${n(i.wide ? i.wide * k : Math.max(0.05, i.w || 0.13) * k0)} w [${dash && dash.reduce((a, b) => a + b) > 0.6 ? dash.map((x) => n(Math.max(x, 0.1))).join(' ') : ''}] 0 d`); }
    let d = ''; for (const s of i.subs) { for (let q = 0; q < s.length; q += 2) d += `${n(s[q] * k + ox)} ${n(s[q + 1] * k + oy)} ${q ? 'l' : 'm'} `; if (i.closed) d += 'h '; }
    out.push(d + (i.fill ? 'f*' : 'S'));
  }
  page.node.addContentStream(doc.context.register(doc.context.flateStream(out.join('\n'))));
  return doc.save();
}
async function picture(doc, page, s, rgb) {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const size = 64, probe = new OffscreenCanvas(1, 1).getContext('2d'), f = `${size}px Arial, sans-serif`; probe.font = f;
  const w = Math.min(8000, Math.ceil(probe.measureText(s).width) + 2), h = Math.ceil(size * 1.5), base = Math.round(size * 1.1), c = new OffscreenCanvas(w, h), x = c.getContext('2d');
  x.font = f; x.fillStyle = hex(rgb); x.fillText(s, 0, base, w);
  const img = await doc.embedPng(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()), u = size * CAP;
  return { key: page.node.newXObject('P', img.ref).toString(), w: w / u, h: h / u, below: (h - base) / u };
}

/* ---------- PDF line work to a drawing ---------- */
// shapes: {verts: [[x, y, bulge]], closed, rgb, fill, w} and {text, x, y, h, angle, rgb}, already in drawing units
export function build(shapes, unit) {
  const doc = new A.CadDocument(A.ACadVersion.AC1024); doc.header.insUnits = unit; const layers = {};
  const layer = (name) => { if (!layers[name]) { layers[name] = new A.Layer(name); doc.layers.add(layers[name]); } return layers[name]; };
  const colour = (c) => (c.every((x) => x < 40) || c.every((x) => x > 250) ? A.Color.byLayer : new A.Color(...c));
  const weights = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];
  for (const s of shapes) {
    let e;
    if (s.text) { e = new A.TextEntity(s.text); e.height = s.h; e.insertPoint = new A.XYZ(s.x, s.y, 0); e.rotation = s.angle; e.layer = layer('Text'); } else if (s.fill) {
      e = new A.Hatch(); e.isSolid = true; e.pattern = A.HatchPattern.solid;
      for (const l of s.loops) { const b = new A.HatchBoundaryPathPolyline(); b.isClosed = true; b.vertices = l.map((v) => new A.XYZ(v[0], v[1], v[2] || 0)); const p = new A.HatchBoundaryPath([b]); e.paths.push(p); }
      e.layer = layer('Fills');
    } else {
      const v = s.verts, c = s.closed && roundOne(v);
      if (c) { e = new A.Circle(); e.center = new A.XYZ(c[0], c[1], 0); e.radius = c[2]; } else if (v.length === 2 && !v[0][2] && !s.closed) e = new A.Line(new A.XYZ(v[0][0], v[0][1], 0), new A.XYZ(v[1][0], v[1][1], 0));
      else { e = new A.LwPolyline(v.map((p) => { const q = new A.LwPolylineVertex(new A.XY(p[0], p[1])); q.bulge = p[2] || 0; return q; })); e.isClosed = s.closed; }
      e.layer = layer('Lines'); const w = (s.w || 0) * 100; e.lineWeight = weights.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a));
    }
    e.color = colour(s.rgb); doc.modelSpace.entities.add(e);
  }
  return doc;
}
function roundOne(v) { // a closed ring of arcs around one centre is a circle
  if (v.length < 2) return null; let c = null, turn = 0;
  for (let i = 0; i < v.length; i++) {
    const [x, y, k] = v[i], q = v[(i + 1) % v.length]; if (!k) return null;
    const dx = q[0] - x, dy = q[1] - y, h = (1 - k * k) / (4 * k), a = [(x + q[0]) / 2 - dy * h, (y + q[1]) / 2 + dx * h]; a.push(Math.hypot(x - a[0], y - a[1])); turn += 4 * Math.atan(k);
    if (!c) c = a; else if (Math.hypot(a[0] - c[0], a[1] - c[1]) > c[2] * 0.01 || Math.abs(a[2] - c[2]) > c[2] * 0.01) return null;
  }
  return Math.abs(Math.abs(turn) - 2 * Math.PI) < 0.05 ? c : null;
}

// A traced hand sketch (see sketch.js) as a drawing: real lines, circles, arcs and splines
export function buildSketch(shapes, unit) {
  const doc = new A.CadDocument(A.ACadVersion.AC1024); doc.header.insUnits = unit; const layers = {}, P = ([x, y]) => new A.XYZ(x, y, 0);
  const put = (e, name) => { if (!layers[name]) { layers[name] = new A.Layer(name); doc.layers.add(layers[name]); } e.layer = layers[name]; e.color = A.Color.byLayer; doc.modelSpace.entities.add(e); };
  const spline = (c) => { // Bézier pieces joined into one cubic spline
    const e = new A.Spline(), n = c.length; e.degree = 3; e.controlPoints = [P(c[0][0]), ...c.flatMap((z) => z.slice(1).map(P))]; e.weights = e.controlPoints.map(() => 1);
    e.knots = [0, 0, 0, 0, ...Array.from({ length: n - 1 }, (_, i) => [i + 1, i + 1, i + 1]).flat(), n, n, n, n]; e.flags = A.SplineFlags.Planar; return e;
  };
  for (const s of shapes) {
    if (s.line) put(new A.Line(P(s.line[0]), P(s.line[1])), 'Lines');
    else if (s.circle) { const e = new A.Circle(); e.center = P(s.circle.c); e.radius = s.circle.r; put(e, 'Circles and arcs'); } else if (s.arc) {
      const a = round3(s.arc); if (!a) { put(new A.Line(P(s.arc[0]), P(s.arc[2])), 'Lines'); continue; }
      const e = new A.Arc(), up = (t) => ((t % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); e.center = P(a.c); e.radius = a.r; [e.startAngle, e.endAngle] = (a.s > 0 ? [a.a, a.b] : [a.b, a.a]).map(up); put(e, 'Circles and arcs'); // arcs always run anticlockwise
    } else if (s.wall) {
      const e = new A.Hatch(); e.isSolid = true; e.pattern = A.HatchPattern.solid; for (const l of s.wall) { const b = new A.HatchBoundaryPathPolyline(); b.isClosed = true; b.vertices = l.map(P); e.paths.push(new A.HatchBoundaryPath([b])); } put(e, 'Wall fill');
      for (const l of s.wall) { const o = new A.LwPolyline(l.map((p) => new A.LwPolylineVertex(new A.XY(p[0], p[1])))); o.isClosed = true; put(o, 'Walls'); }
    } else if (s.solid) {
      const e = new A.Hatch(); e.isSolid = true; e.pattern = A.HatchPattern.solid;
      for (const c of s.solid) { const b = new A.HatchBoundaryPathPolyline(); b.isClosed = true; b.vertices = c.flatMap((z) => { const L = Math.hypot(z[3][0] - z[0][0], z[3][1] - z[0][1]), bow = Math.max(...[1, 2].map((i) => Math.abs((z[3][0] - z[0][0]) * (z[0][1] - z[i][1]) - (z[0][0] - z[i][0]) * (z[3][1] - z[0][1])) / (L || 1))), n = L && bow < L * 0.004 ? 1 : 10; return Array.from({ length: n }, (_, i) => { const t = i / n, u = 1 - t; return new A.XYZ(...[0, 1].map((k) => u * u * u * z[0][k] + 3 * u * u * t * z[1][k] + 3 * u * t * t * z[2][k] + t * t * t * z[3][k]), 0); }); }); e.paths.push(new A.HatchBoundaryPath([b])); }
      put(e, 'Black areas'); for (const c of s.solid) put(spline(c), 'Outlines');
    } else put(spline(s.curve), s.mark ? 'Small marks' : 'Curves');
  }
  return doc;
}
