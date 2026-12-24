// Runs CAD conversions away from the page, so the page stays responsive and Cancel is instant.
import { read, write, flatten, toSvg, toPdf, build } from './cad.js';
const NAMES = { '3DSOLID': '3D solids', REGION: 'regions', IMAGE: 'pictures', OLE2FRAME: 'embedded objects', BODY: '3D solids', SURFACE: 'surfaces', ACAD_PROXY_ENTITY: 'special objects from add-ons' };
self.onmessage = async ({ data: q }) => {
  const notes = [], note = (t) => { if (!notes.includes(t)) notes.push(t); };
  try {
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
