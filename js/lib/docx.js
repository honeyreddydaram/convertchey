// Writes a Word file from a small HTML document: headings, paragraphs, lists, tables, bold, italic, links and so on.
import { zipSync, strToU8 } from '../../vendor/fflate/browser.js';

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
// eslint-disable-next-line no-control-regex
const esc = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|TABLE|BLOCKQUOTE|PRE|HR|SECTION|ARTICLE|MAIN|HEADER|FOOTER|FIGURE|DL|DT|DD|NAV|ASIDE|DETAILS|SUMMARY|FIGCAPTION|ADDRESS|FORM)$/;
const SKIP = /^(SCRIPT|STYLE|HEAD|TITLE|TEMPLATE|NOSCRIPT|SVG|IMG|VIDEO|AUDIO|IFRAME|META|LINK)$/i;

export function htmlToDocx(body) {
  const links = [], nums = [];
  const run = (text, f) => {
    const pr = (f.b ? '<w:b/>' : '') + (f.i ? '<w:i/>' : '') + (f.s ? '<w:strike/>' : '') + (f.link ? '<w:color w:val="0563C1"/>' : '') + (f.u || f.link ? '<w:u w:val="single"/>' : '') + (f.v ? `<w:vertAlign w:val="${f.v}"/>` : '');
    const font = f.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : '';
    const t = text.split('\n').map((l) => `<w:t xml:space="preserve">${esc(l)}</w:t>`).join('<w:br/>').replace(/\t/g, '</w:t><w:tab/><w:t xml:space="preserve">');
    return `<w:r>${pr || font ? `<w:rPr>${font}${pr}</w:rPr>` : ''}${t}</w:r>`;
  };
  function inline(node, f) {
    if (node.nodeType === 3) { const t = f.pre ? node.data : node.data.replace(/[ \t\r\n]+/g, ' '); return t ? run(t, f) : ''; }
    if (node.nodeType !== 1 || SKIP.test(node.nodeName)) return '';
    const n = node.nodeName;
    if (n === 'BR') return '<w:r><w:br/></w:r>';
    if (n === 'INPUT') return node.type === 'checkbox' ? run(node.checked || node.hasAttribute('checked') ? '☑ ' : '☐ ', f) : '';
    const g = { ...f };
    if (/^(B|STRONG|TH)$/.test(n)) g.b = 1; if (/^(I|EM|CITE)$/.test(n)) g.i = 1; if (/^(U|INS)$/.test(n)) g.u = 1; if (/^(S|DEL|STRIKE)$/.test(n)) g.s = 1; if (/^(CODE|KBD|SAMP|TT)$/.test(n)) g.code = 1; if (n === 'SUP') g.v = 'superscript'; if (n === 'SUB') g.v = 'subscript';
    const href = n === 'A' && /^(https?:|mailto:)/i.test(node.getAttribute('href') || '') && !f.link && node.getAttribute('href');
    if (href) g.link = 1;
    const kids = [...node.childNodes].map((c) => inline(c, g)).join('');
    if (!href || !kids) return kids;
    links.push(href); return `<w:hyperlink r:id="link${links.length}">${kids}</w:hyperlink>`;
  }
  const para = (runs, ctx) => `<w:p>${ctx.style || ctx.list || ctx.brk ? `<w:pPr>${ctx.style ? `<w:pStyle w:val="${ctx.style}"/>` : ''}${ctx.brk ? '<w:pageBreakBefore/>' : ''}${ctx.list ? `<w:numPr><w:ilvl w:val="${ctx.list[1]}"/><w:numId w:val="${ctx.list[0]}"/></w:numPr>` : ''}</w:pPr>` : ''}${runs}</w:p>`;
  function block(node, ctx) {
    const n = node.nodeName; let c = ctx;
    if (SKIP.test(n)) return '';
    if (n === 'HR') return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr></w:pPr></w:p>';
    if (n === 'TABLE') return table(node, ctx);
    if (/^H[1-6]$/.test(n)) c = { ...ctx, style: 'Heading' + n[1] };
    if (n === 'BLOCKQUOTE') c = { ...ctx, style: 'Quote' };
    if (n === 'PRE') c = { ...ctx, style: 'Code', f: { ...ctx.f, pre: 1, code: 1 } };
    if (n === 'P' && node.classList.contains('page')) c = { ...ctx, brk: 1 };
    if (n === 'UL' || n === 'OL') {
      nums.push([n === 'OL', parseInt(node.getAttribute('start'), 10) || 1]);
      const list = [nums.length, Math.min(8, (ctx.level ?? -1) + 1)];
      return [...node.children].map((li) => (/^(UL|OL)$/.test(li.nodeName) ? block(li, { ...ctx, level: list[1] }) : flow(li, { ...ctx, list, level: list[1], style: 'ListParagraph' }))).join('');
    }
    return flow(node, c);
  }
  function flow(node, ctx) { // inline pieces between blocks are gathered into paragraphs
    let out = '', runs = '', text = '', c = ctx;
    const flush = () => { if (text.trim() || /w:br|w:hyperlink/.test(runs)) { out += para(runs, c); if (c.list) c = { ...c, list: null }; if (c.brk) c = { ...c, brk: 0 }; } runs = ''; text = ''; };
    for (const k of node.childNodes) {
      if (k.nodeType === 1 && (BLOCK.test(k.nodeName) || k.querySelector?.('p,table,ul,ol,h1,h2,h3,h4,h5,h6,pre,blockquote'))) { flush(); out += block(k, c); if (c.list && !/^(UL|OL)$/.test(k.nodeName)) c = { ...c, list: null }; } else {
        let r = inline(k, c.f);
        if (!runs && !c.f.pre) r = r.replace(/(<w:t xml:space="preserve">) +/, '$1');
        if (k.textContent || k.nodeType === 1) { runs += r; text += k.nodeName === 'INPUT' ? 'x' : k.textContent; }
      }
    }
    flush(); return out;
  }
  function table(t, ctx) {
    const rows = [...t.rows]; if (!rows.length) return '';
    const cols = Math.max(...rows.map((r) => [...r.cells].reduce((a, c) => a + (c.colSpan || 1), 0)));
    const w = Math.floor(9360 / cols);
    const xml = rows.map((r) => `<w:tr>${[...r.cells].map((c) => {
      const f = c.nodeName === 'TH' ? { ...ctx.f, b: 1 } : ctx.f, span = c.colSpan || 1;
      let inner = flow(c, { f }); if (!/<\/w:p>$/.test(inner)) inner += '<w:p/>';
      return `<w:tc><w:tcPr><w:tcW w:w="${w * span}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}</w:tcPr>${inner}</w:tc>`;
    }).join('')}</w:tr>`).join('');
    const edge = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${w * cols}" w:type="dxa"/><w:tblBorders>${edge}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${w}"/>`.repeat(cols)}</w:tblGrid>${xml}</w:tbl><w:p/>`;
  }
  const content = flow(body, { f: {} }) || '<w:p/>';
  const style = (id, name, ppr, rpr, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${extra}<w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  const styles = `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${[36, 30, 26, 24, 22, 22].map((s, i) => style(`Heading${i + 1}`, `heading ${i + 1}`, `<w:keepNext/><w:spacing w:before="${300 - i * 30}" w:after="100"/><w:outlineLvl w:val="${i}"/>`, `<w:b/><w:sz w:val="${s}"/>`, '<w:next w:val="Normal"/>')).join('')}${style('Quote', 'Quote', '<w:ind w:left="560"/>', '<w:i/>')}${style('Code', 'Code', '<w:spacing w:after="140" w:line="240" w:lineRule="auto"/>', '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/>')}${style('ListParagraph', 'List Paragraph', '<w:spacing w:after="60"/><w:contextualSpacing/>', '')}</w:styles>`;
  const levels = (ol) => Array.from({ length: 9 }, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${ol ? ['decimal', 'lowerLetter', 'lowerRoman'][i % 3] : 'bullet'}"/><w:lvlText w:val="${ol ? `%${i + 1}.` : ['•', '◦', '▪'][i % 3]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${(i + 1) * 500}" w:hanging="360"/></w:pPr></w:lvl>`).join('');
  const numbering = `<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${levels(false)}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${levels(true)}</w:abstractNum>${nums.map(([ol, s], i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${ol ? 1 : 0}"/>${ol ? Array.from({ length: 9 }, (_, l) => `<w:lvlOverride w:ilvl="${l}"><w:startOverride w:val="${s}"/></w:lvlOverride>`).join('') : ''}</w:num>`).join('')}</w:numbering>`;
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006', M = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  const files = {
    '[Content_Types].xml': `<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${M}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${M}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${M}.numbering+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${R}/numbering" Target="numbering.xml"/>${links.map((l, i) => `<Relationship Id="link${i + 1}" Type="${R}/hyperlink" Target="${esc(l)}" TargetMode="External"/>`).join('')}</Relationships>`,
    'word/document.xml': `<w:document ${NS}><w:body>${content}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    'word/styles.xml': styles, 'word/numbering.xml': numbering,
  };
  return new Blob([zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(HEAD + v)])))], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
