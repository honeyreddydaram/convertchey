// Runs CAD conversions away from the page, so the page stays responsive and Cancel is instant.
import { read, write, flatten, toSvg, toPdf, build, buildSketch } from './cad.js';
import { trace, place, sketchSvg } from './sketch.js';
import { compareDrawings } from './cad-diff.js';
const NAMES = { '3DSOLID': '3D solids', REGION: 'regions', IMAGE: 'pictures', OLE2FRAME: 'embedded objects', BODY: '3D solids', SURFACE: 'surfaces', ACAD_PROXY_ENTITY: 'special objects from add-ons' };
self.onmessage = async ({ data: q }) => {
  const notes = [], note = (t) => { if (!notes.includes(t)) notes.push(t); };
  try {
    if (q.old) {
      const open = (f, which) => { try { return read(f.buffer, f.kind); } catch (e) { throw new Error(`${which} drawing: ${e.message}`); } };
      const r = compareDrawings(open(q.old, 'Old'), open(q.new, 'New')), miss = [...new Set(Object.keys(r.missing).map((k) => NAMES[k] || k))];
      if (miss.length) r.notes.push(`Not compared: ${miss.join(', ')}.`);
      if (r.cut) r.notes.push('These drawings are extremely detailed, so part of them was left out.');
      self.postMessage(r); return;
    }
    if (q.sketch) {
      const r = trace(q.sketch, (at, text) => self.postMessage({ at, text })), d = place(r.shapes, q.width), n = {};
      for (const s of r.shapes) { const k = s.mark ? 'small mark' : s.line ? 'line' : s.circle ? 'circle' : s.arc ? 'arc' : s.wall ? 'wall outline' : s.solid ? 'black shape' : 'smooth curve'; n[k] = (n[k] || 0) + 1; }
      note(`Found ${Object.entries(n).map(([k, c]) => `${c} ${k}${c === 1 ? '' : 's'}`).join(', ')}.`); if (r.border) note('The dark area around the paper was left out.');
      self.postMessage({ at: 0.85, text: 'Writing the drawing…' }); const text = new TextEncoder(), preview = text.encode(sketchSvg(d));
      self.postMessage({ out: q.to === 'svg' ? text.encode(sketchSvg(d, { 4: 'mm', 5: 'cm', 1: 'in' }[q.unit])) : write(buildSketch(d.shapes, q.unit), q.to, q.release, note), preview, notes }); return;
    }
    const doc = q.shapes ? build(q.shapes, q.unit) : read(q.buffer, q.kind); let out;
    if (q.to === 'dwg' || q.to === 'dxf') out = write(doc, q.to, q.release, note);
    else {
      const flat = flatten(doc, { black: q.black }), miss = [...new Set(Object.keys(flat.missing).map((k) => NAMES[k] || k))];
      if (miss.length) note(`Not shown: ${miss.join(', ')}.`);
      if (flat.cut) note('This drawing is extremely detailed, so part of it was left out.');
      if (flat.paper) note('The main drawing area was empty, so the layout page was used.');
      if (q.real && !flat.mm) note('This drawing does not say which unit it uses, so real size was not possible.');
      out = q.to === 'pdf' ? await toPdf(flat, q) : new TextEncoder().encode(toSvg(flat, q));
    }
    self.postMessage({ out, notes });
  } catch (e) { console.warn(e); self.postMessage({ error: e.message || String(e) }); }
};
