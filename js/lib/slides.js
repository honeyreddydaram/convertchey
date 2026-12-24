// Draws PowerPoint slides as pictures, finds where their text is, and writes new PowerPoint files.
import { zipSync, strToU8 } from '../../vendor/fflate/browser.js';

const dataUri = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- opening a presentation and drawing its slides ---------- */
export async function openSlides(file) {
  const buffer = await file.arrayBuffer(), b = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
  if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error(`${file.name} is in the old PowerPoint format (before 2007) or is locked with a password. Open it in PowerPoint and save it as .pptx without a password first.`);
  const lib = await import('../../vendor/pptx-renderer/pptx-renderer.mjs');
  if (b[0] !== 0x50 || b[1] !== 0x4b) throw new Error(`${file.name} is not a working PowerPoint file. It may be damaged.`);
  let pres; // read in full, not with lazySlides: hidden slides are only known after reading them
  try { pres = lib.buildPresentation(await lib.parseZip(buffer, { ...lib.RECOMMENDED_ZIP_LIMITS, maxEntryUncompressedBytes: 2 ** 28, maxTotalUncompressedBytes: 2 ** 30, maxMediaBytes: 2 ** 29 })); } catch (e) {
    console.warn(e); throw new Error(/limit|exceed/i.test(e.message) ? 'This presentation is too big for the browser. Make its pictures or videos smaller and try again.' : `${file.name} could not be opened. It may be damaged or not a PowerPoint file.`);
  }
  if (!pres.slides.length) throw new Error('This presentation has no slides.');
  // Slides are laid out off screen, shut away from this site's own styles.
  const host = document.createElement('div'); host.inert = true; host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'all:initial;position:fixed;left:-30000px;top:0;contain:strict;width:' + pres.width + 'px;height:' + pres.height + 'px';
  const room = host.attachShadow({ mode: 'open' }), urls = new Map(), inline = new Map(); document.body.append(host);
  const asData = (u) => { if (!inline.has(u)) inline.set(u, fetch(u).then((r) => r.blob()).then(dataUri).catch(() => '')); return inline.get(u); };

  async function draw(slide, width) {
    const charts = new Set(), bad = []; let hd;
    hd = lib.renderSlide(pres, slide, { externalMedia: 'block', mediaUrlCache: urls, chartInstances: charts, pdfjs: false, onNodeError: (id, e) => { console.warn(id, e); bad.push(id); } });
    try {
      const el = hd.element; room.replaceChildren(el);
      await Promise.race([hd.ready, wait(8000)]);
      for (const c of charts) try { c.setOption({ animation: false }); c.resize({ animation: { duration: 0 } }); } catch { /* drawn as it is */ }
      await Promise.race([Promise.all([document.fonts?.ready, ...[...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))]), wait(8000)]);
      await wait(charts.size ? 60 : 0);
      const words = findText(el, pres), big = width / pres.width, copy = el.cloneNode(true);
      const from = [...el.querySelectorAll('canvas')], to = [...copy.querySelectorAll('canvas')];
      from.forEach((c, i) => { // canvases lose their picture when copied; charts are drawn again at full sharpness
        const img = document.createElement('img'), chart = [...charts].find((x) => x.getDom().contains(c)); img.style.cssText = c.style.cssText;
        const r = c.getBoundingClientRect(); if (!c.style.width) { img.style.width = `${c.offsetWidth || r.width}px`; img.style.height = `${c.offsetHeight || r.height}px`; }
        try { img.src = chart && chart.getDom().querySelectorAll('canvas').length === 1 ? chart.getDataURL({ type: 'png', pixelRatio: Math.min(4, Math.max(1, big)) }) : c.toDataURL(); } catch { return; }
        to[i].replaceWith(img);
      });
      for (const m of copy.querySelectorAll('video, audio, iframe, script')) m.remove();
      const jobs = [];
      for (const e of [copy, ...copy.querySelectorAll('*')]) {
        for (const a of ['src', 'href', 'xlink:href']) { const v = e.getAttribute(a); if (v?.startsWith('blob:')) jobs.push(asData(v).then((d) => e.setAttribute(a, d))); }
        const st = e.getAttribute('style'); if (st?.includes('blob:')) jobs.push((async () => { let s = st; for (const [, u] of st.matchAll(/url\(["']?(blob:[^"')]+)["']?\)/g)) s = s.replaceAll(u, await asData(u)); e.setAttribute('style', s); })());
      }
      await Promise.all(jobs);
      const w = Math.round(width), high = Math.round(pres.height * big);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${high}" viewBox="0 0 ${pres.width} ${pres.height}"><foreignObject x="0" y="0" width="${pres.width}" height="${pres.height}">${new XMLSerializer().serializeToString(copy).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')}</foreignObject></svg>`;
      const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      try { await img.decode(); } catch { throw new Error('This browser could not draw a slide. Try the newest Chrome, Edge or Firefox.'); }
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = high; const x = canvas.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, w, high); x.drawImage(img, 0, 0, w, high);
      try { x.getImageData(0, 0, 1, 1); } catch { throw new Error('This browser does not allow slides to be saved. Use the newest Chrome, Edge or Firefox.'); }
      return { canvas, words: words.words, links: words.links, bad: bad.length };
    } finally { hd.dispose(); room.replaceChildren(); }
  }
  return { slides: pres.slides, width: pres.width, height: pres.height, draw, close() { host.remove(); for (const u of urls.values()) if (u.startsWith?.('blob:')) URL.revokeObjectURL(u); } };
}

function findText(el, pres) { // every word with its place on the slide, for the hidden text layer
  const o = el.getBoundingClientRect(), k = pres.width / (o.width || pres.width), words = [], links = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange();
  const box = (r) => ({ x: (r.left - o.left) * k, y: (r.top - o.top) * k, w: r.width * k, h: r.height * k });
  for (let n; (n = walk.nextNode());) {
    if (!n.data.trim() || n.parentElement.closest('style, script, title, desc') || getComputedStyle(n.parentElement).visibility === 'hidden') continue;
    for (const m of n.data.matchAll(/[\u2e80-\uffef]|[^\s\u2e80-\uffef]+/g)) {
      range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length); const r = range.getClientRects()[0]; if (!r?.width) continue;
      words.push({ text: m[0] + (/\s/.test(n.data[m.index + m[0].length] ?? ' ') ? ' ' : ''), ...box(r) });
    }
  }
  for (const a of el.querySelectorAll('a[href]')) if (/^(https?|mailto):/i.test(a.getAttribute('href'))) for (const r of a.getClientRects()) if (r.width) links.push({ url: a.getAttribute('href'), ...box(r) });
  return { words, links };
}

/* ---------- invisible, searchable text in a PDF ---------- */
// An empty font (type 3) whose letters draw nothing but still say which character they are, so every script can be searched and copied.
export function textLayer(doc, lib) {
  const { PDFName, PDFString } = lib, fonts = [], codes = new Map(), ctx = doc.context;
  const codeOf = (ch) => { if (!codes.has(ch)) { const n = codes.size, f = Math.floor(n / 250); if (!fonts[f]) fonts[f] = { ref: ctx.nextRef(), chars: [] }; fonts[f].chars.push(ch); codes.set(ch, [f, (n % 250) + 1]); } return codes.get(ch); };
  return {
    add(page, words, k, height) {
      const out = ['BT 3 Tr'], used = new Set();
      for (const w of words) {
        const parts = []; for (const ch of w.text) { const [f, c] = codeOf(ch); used.add(f); if (parts.at(-1)?.[0] !== f) parts.push([f, '']); parts.at(-1)[1] += c.toString(16).padStart(2, '0'); }
        const size = w.h * k, solid = [...w.text.trimEnd()].length; if (!(size > 0) || !solid) continue;
        out.push(`${(w.w * k / (solid * size * 0.5) * 100).toFixed(2)} Tz 1 0 0 1 ${(w.x * k).toFixed(2)} ${(height - (w.y + w.h * 0.8) * k).toFixed(2)} Tm ${parts.map(([f, s]) => `/Z${f} ${size.toFixed(2)} Tf <${s}> Tj`).join(' ')}`);
      }
      out.push('ET'); if (!used.size) return;
      for (const f of used) page.node.setFontDictionary(PDFName.of(`Z${f}`), fonts[f].ref);
      page.node.addContentStream(ctx.register(ctx.flateStream(out.join('\n'))));
    },
    link(page, l, k, height) {
      page.node.addAnnot(ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Border: [0, 0, 0], Rect: [l.x * k, height - (l.y + l.h) * k, (l.x + l.w) * k, height - l.y * k], A: { S: 'URI', URI: PDFString.of(encodeURI(decodeURI(l.url)).replace(/[()\\]/g, encodeURIComponent)) } })));
    },
    finish() {
      const blank = ctx.register(ctx.stream('500 0 d0'));
      for (const f of fonts) {
        const n = f.chars.length, hex = (ch) => { let s = ''; for (let i = 0; i < ch.length; i++) s += ch.charCodeAt(i).toString(16).padStart(4, '0'); return s; }, rows = f.chars.map((ch, i) => `<${(i + 1).toString(16).padStart(2, '0')}> <${hex(ch)}>`), groups = [];
        for (let i = 0; i < n; i += 100) groups.push(`${Math.min(100, n - i)} beginbfchar\n${rows.slice(i, i + 100).join('\n')}\nendbfchar`);
        const map = ctx.register(ctx.flateStream(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /T def /CMapType 2 def\n1 begincodespacerange <00> <ff> endcodespacerange\n${groups.join('\n')}\nendcmap end end`));
        const procs = {}, diff = [1]; f.chars.forEach((_, i) => { procs[`g${i + 1}`] = blank; diff.push(PDFName.of(`g${i + 1}`)); });
        ctx.assign(f.ref, ctx.obj({ Type: 'Font', Subtype: 'Type3', FontBBox: [0, 0, 500, 1000], FontMatrix: [0.001, 0, 0, 0.001, 0, 0], CharProcs: procs, Encoding: { Type: 'Encoding', Differences: diff }, FirstChar: 1, LastChar: n, Widths: Array(n).fill(500), ToUnicode: map, Resources: {} }));
      }
    },
  };
}

/* ---------- writing a PowerPoint file ---------- */
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', O = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006';
const NS = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${O}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;
// eslint-disable-next-line no-control-regex
const esc = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rels = (list) => `${HEAD}<Relationships xmlns="${PKG}/relationships">${list.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${O}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
const TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const E = (pt) => Math.round(pt * 12700);

// slides: {image: {bytes, type} | null, fill: 'rrggbb' | null, boxes: [{x, y, w, h, rot, align, gap, indent, paras: [{sign, colour, lines: [[{text, size, font, bold, italic, colour}]]}]}]}, sizes in points
export function writePptx(slides, width, height) {
  const files = {}, put = (n, s) => { files[n] = typeof s === 'string' ? strToU8(s) : [s, { level: 0 }]; };
  const run = (r) => { const at = `lang="en-US" sz="${Math.min(400000, Math.max(100, Math.round(r.size * 10) * 10))}"${r.bold ? ' b="1"' : ''}${r.italic ? ' i="1"' : ''} dirty="0"`; return `<a:r><a:rPr ${at}><a:solidFill><a:srgbClr val="${r.colour}"/></a:solidFill>${['latin', 'ea', 'cs'].map((t) => `<a:${t} typeface="${esc(r.font)}"/>`).join('')}</a:rPr><a:t>${esc(r.text)}</a:t></a:r>`; };
  slides.forEach((s, i) => {
    const n = i + 1, list = [['slideLayout', '../slideLayouts/slideLayout1.xml']]; let bg = '';
    if (s.image) { put(`ppt/media/image${n}.${s.image.type}`, s.image.bytes); list.push(['image', `../media/image${n}.${s.image.type}`]); bg = '<a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="rId2"/><a:srcRect/><a:stretch><a:fillRect/></a:stretch></a:blipFill>'; } else if (s.fill && s.fill !== 'ffffff') bg = `<a:solidFill><a:srgbClr val="${s.fill}"/></a:solidFill>`;
    const shapes = s.boxes.map((b, j) => `<p:sp><p:nvSpPr><p:cNvPr id="${j + 2}" name="Text ${j + 1}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm${b.rot ? ` rot="${Math.round(((b.rot % 360) + 360) % 360 * 60000)}"` : ''}><a:off x="${E(b.x)}" y="${E(b.y)}"/><a:ext cx="${Math.max(1, E(b.w))}" cy="${Math.max(1, E(b.h))}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/>${b.paras.map((q) => `<a:p><a:pPr${q.sign ? ` marL="${E(b.indent)}" indent="${-E(b.indent)}"` : ''} algn="${b.align}">${b.gap ? `<a:lnSpc><a:spcPct val="${Math.round(b.gap * 1000) * 100}"/></a:lnSpc>` : ''}<a:spcBef><a:spcPts val="0"/></a:spcBef>${q.sign ? `<a:buClr><a:srgbClr val="${q.colour}"/></a:buClr><a:buFont typeface="Arial"/><a:buChar char="${esc(q.sign)}"/>` : '<a:buNone/>'}</a:pPr>${q.lines.map((l) => l.map(run).join('')).join('<a:br/>')}</a:p>`).join('')}</p:txBody></p:sp>`).join('');
    put(`ppt/slides/slide${n}.xml`, `${HEAD}<p:sld ${NS}><p:cSld>${bg ? `<p:bg><p:bgPr>${bg}<a:effectLst/></p:bgPr></p:bg>` : ''}<p:spTree>${TREE}${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`);
    put(`ppt/slides/_rels/slide${n}.xml.rels`, rels(list));
  });
  const type = (part, t) => `<Override PartName="/ppt/${part}.xml" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`, P = 'presentationml.';
  put('[Content_Types].xml', `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>${type('presentation', P + 'presentation.main')}${type('slideMasters/slideMaster1', P + 'slideMaster')}${type('slideLayouts/slideLayout1', P + 'slideLayout')}${type('theme/theme1', 'theme')}${slides.map((_, i) => type(`slides/slide${i + 1}`, P + 'slide')).join('')}</Types>`);
  put('_rels/.rels', rels([['officeDocument', 'ppt/presentation.xml']]));
  put('ppt/presentation.xml', `${HEAD}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${E(width)}" cy="${E(height)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  put('ppt/_rels/presentation.xml.rels', rels([['slideMaster', 'slideMasters/slideMaster1.xml'], ['theme', 'theme/theme1.xml'], ...slides.map((_, i) => ['slide', `slides/slide${i + 1}.xml`])]));
  put('ppt/slideMasters/slideMaster1.xml', `${HEAD}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${TREE}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`);
  put('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([['slideLayout', '../slideLayouts/slideLayout1.xml'], ['theme', '../theme/theme1.xml']]));
  put('ppt/slideLayouts/slideLayout1.xml', `${HEAD}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  put('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['slideMaster', '../slideMasters/slideMaster1.xml']]));
  const col = { dk1: '000000', lt1: 'FFFFFF', dk2: '44546A', lt2: 'E7E6E6', accent1: '4472C4', accent2: 'ED7D31', accent3: 'A5A5A5', accent4: 'FFC000', accent5: '5B9BD5', accent6: '70AD47', hlink: '0563C1', folHlink: '954F72' }, font = '<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/>', ph = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  put('ppt/theme/theme1.xml', `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Plain"><a:themeElements><a:clrScheme name="Plain">${Object.entries(col).map(([k, v]) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`).join('')}</a:clrScheme><a:fontScheme name="Plain"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="Plain"><a:fillStyleLst>${ph.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${[6350, 12700, 19050].map((w) => `<a:ln w="${w}">${ph}</a:ln>`).join('')}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${ph.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`);
  return zipSync(files);
}
