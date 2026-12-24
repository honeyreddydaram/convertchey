// HTML, Markdown, plain text and printing. Needs a browser.
export async function clean(html) { // removes scripts and anything else that could run
  const { default: P } = await import('../../vendor/dompurify/purify.es.mjs');
  return P.sanitize(html, { FORBID_TAGS: ['style', 'form'], FORBID_ATTR: ['style'] });
}
export async function markdownToHtml(md) { return (await import('../../vendor/marked/marked.esm.js')).marked.parse(md, { gfm: true }); }
export async function htmlToMarkdown(html) {
  const { default: T } = await import('../../vendor/turndown/turndown.browser.es.js');
  const t = new T({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
  t.remove(['script', 'style', 'title']);
  t.addRule('strike', { filter: ['del', 's'], replacement: (c) => `~~${c}~~` });
  t.addRule('table', { filter: 'table', replacement: (_, n) => {
    const rows = [...n.rows].map((r) => [...r.cells].map((c) => t.turndown(c.innerHTML).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|')));
    if (!rows.length) return '';
    const w = Math.max(...rows.map((r) => r.length)), line = (r) => `| ${Array.from({ length: w }, (_x, i) => r[i] ?? '').join(' | ')} |`;
    return `\n\n${line(rows[0])}\n|${' --- |'.repeat(w)}\n${rows.slice(1).map(line).join('\n')}\n\n`;
  } });
  return t.turndown(html);
}
export const toBody = (html) => new DOMParser().parseFromString(html, 'text/html').body;
export function htmlToText(html) {
  const out = [];
  const walk = (n, pre) => {
    if (n.nodeType === 3) { out.push(pre ? n.data : n.data.replace(/\s+/g, ' ')); return; }
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TITLE)$/.test(n.nodeName)) return;
    const N = n.nodeName;
    if (N === 'BR') { out.push('\n'); return; }
    const big = /^(P|H[1-6]|UL|OL|TABLE|BLOCKQUOTE|PRE)$/.test(N), line = /^(DIV|LI|TR|SECTION|ARTICLE|DT|DD)$/.test(N);
    if (big) out.push('\n\n'); else if (line) out.push('\n');
    if (N === 'LI') out.push(n.parentNode.nodeName === 'OL' ? `${[...n.parentNode.children].indexOf(n) + (n.parentNode.start || 1)}. ` : '- ');
    n.childNodes.forEach((c) => walk(c, pre || N === 'PRE'));
    if (/^(TD|TH)$/.test(N) && n.nextElementSibling) out.push('\t');
    if (big) out.push('\n\n'); else if (line) out.push('\n');
  };
  walk(toBody(html), false);
  return out.join('').replace(/[ ]+\n/g, '\n').replace(/\n[ ]+(?=\S)/g, '\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
const CSS = 'body{font:11.5pt/1.5 Calibri,Carlito,Arial,sans-serif;color:#000;background:#fff;max-width:46em;margin:2em auto;padding:0 1em}h1,h2,h3{line-height:1.2;break-after:avoid}table{border-collapse:collapse;margin:1em 0}td,th{border:1px solid #999;padding:.35em .6em;text-align:left;vertical-align:top}img{max-width:100%}pre{white-space:pre-wrap;background:#f3f3f3;padding:.8em}blockquote{border-left:3px solid #999;margin-left:0;padding-left:1em}@media print{body{margin:0;max-width:none;padding:0}}@page{margin:18mm}';
export const page = (html, title) => `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width">\n<title>${title.replace(/[&<>]/g, '')}</title>\n<style>${CSS}</style>\n</head>\n<body>\n${html.trim()}\n</body>\n</html>\n`;

// Opens the browser's print window, where "Save as PDF" makes a real PDF with selectable text.
export function printHtml(html, title) {
  document.getElementById('print-frame')?.remove();
  const f = document.createElement('iframe');
  f.id = 'print-frame'; f.title = 'Document to print'; f.setAttribute('sandbox', 'allow-same-origin allow-modals'); f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
  f.style.cssText = 'position:fixed;left:-2000px;top:0;width:800px;height:1000px;border:0';
  return new Promise((ok) => {
    f.onload = () => { const old = document.title; document.title = title; f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => { document.title = old; ok(); }, 500); };
    f.srcdoc = page(html, title); document.body.append(f);
  });
}
