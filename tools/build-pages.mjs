// Writes one real page for every converter and group, plus sitemap.xml, robots.txt and 404.html.
// Run it after changing index.html, js/registry.js, js/paths.js or js/pages.js:  node tools/build-pages.mjs
// When the site moves to its own domain, change SITE and run it again.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { TOOLS, CATEGORIES, toolById } from '../js/registry.js';
import { PATHS } from '../js/paths.js';
import { about } from '../js/pages.js';
export const SITE = 'https://honeyreddydaram.github.io/convertchey/';
const root = new URL('../', import.meta.url), NAME = 'ConvertChey';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const sha = (s) => createHash('sha256').update(s).digest('base64');

export async function build() {
  const out = {}, shell = await readFile(new URL('index.html', root), 'utf8');
  const once = (s, re, to) => { if (s.match(new RegExp(re, 'g'))?.length !== 1) throw new Error(`index.html: expected one ${re}`); return s.replace(re, () => to); };
  const seo = (title, desc, url, data) => `<!-- made by tools/build-pages.mjs -->
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${NAME}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}icons/share.png">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<!-- end -->`;
  const block = /<!-- made by tools\/build-pages\.mjs -->[\s\S]*?<!-- end -->/, ld = (o) => ({ '@context': 'https://schema.org', ...o }), free = { '@type': 'Offer', price: '0', priceCurrency: 'USD' };
  const home = { title: shell.match(/<title>(.*?)<\/title>/)[1], desc: shell.match(/<meta name="description" content="(.*?)">/)[1] };
  out['index.html'] = once(shell, block, seo(home.title, home.desc, SITE, ld({ '@type': 'WebSite', name: NAME, url: SITE, description: home.desc })));
  const sub = shell.replace(/(href|src)="(icons|css|js|vendor|manifest)/g, '$1="../$2').replace('<a class="logo" href="./">', '<a class="logo" href="../">').replace('"./vendor/', '"../vendor/');
  const map = sub.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1], ready = once(sub, /'sha256-[^']+'/, `'sha256-${sha(map)}'`);
  for (const [id, [slug, short]] of Object.entries(PATHS)) {
    const t = toolById(id), cat = id.startsWith('c/') ? CATEGORIES.find((c) => c.id === id.slice(2)) : t && CATEGORIES.find((c) => c.id === t.cat), url = `${SITE}${slug}/`, link = (x, extra = '') => `<li><a href="../${PATHS[x.id][0]}/">${esc(x.title)}</a>${extra}</li>`;
    if (!t && !cat && id !== 'all') throw new Error(`Unknown page ${id}`);
    const h1 = t ? t.title : cat ? cat.title : 'All converters', lead = t ? t.desc : cat ? cat.desc : `${TOOLS.length} converters in ${CATEGORIES.length} groups. Choose one to open it.`, title = `${short} | ${NAME}`, desc = `${lead} Free, with no sign-up${t && t.id !== 'currency' ? ', and nothing is uploaded' : ''}.`;
    const trail = [['Home', '../'], ...(id === 'all' ? [] : [['All converters', `../${PATHS.all[0]}/`]]), ...(t ? [[cat.title, `../${PATHS[`c/${cat.id}`][0]}/`]] : [])];
    const group = (c) => `<section><h2><a href="../${PATHS[`c/${c.id}`][0]}/">${esc(c.title)}</a></h2><ul>${TOOLS.filter((x) => x.cat === c.id).map((x) => link(x)).join('')}</ul></section>`;
    const body = t ? `<div class="band layout"><div class="work"><p class="status loading">Loading…</p></div><nav class="side-nav" aria-labelledby="more"><h2 id="more">More in ${esc(cat.title.toLowerCase())}</h2><ul>${TOOLS.filter((x) => x.cat === t.cat).map((x) => link(x)).join('')}</ul></nav></div><div class="band">${about(t)}</div>`
      : `<div class="band">${cat ? `<ul class="hits">${TOOLS.filter((x) => x.cat === cat.id).map((x) => link(x, `<p>${esc(x.desc)}</p>`)).join('')}</ul>` : `<div class="directory">${CATEGORIES.map(group).join('')}</div>`}</div>`;
    const crumbs = ld({ '@type': 'BreadcrumbList', itemListElement: [...trail.map(([n, u]) => [n, new URL(u, url).href]), [h1, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) });
    let p = once(ready, /<title>.*?<\/title>/, `<title>${esc(title)}</title>`); p = once(p, /<meta name="description" content=".*?">/, `<meta name="description" content="${esc(desc)}">`);
    p = once(p, block, seo(title, desc, url, t ? [ld({ '@type': 'WebApplication', name: `${t.title} | ${NAME}`, url, description: lead, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Any', isAccessibleForFree: true, offers: free }), crumbs] : crumbs));
    p = once(p, /<div class="hero loading">.*?<\/div><\/div>/, `<div class="top"><div class="band"><nav class="crumbs" aria-label="Breadcrumb"><ol>${trail.map(([n, u]) => `<li><a href="${u}">${esc(n)}</a></li>`).join('')}</ol></nav><h1 tabindex="-1">${esc(h1)}</h1><p>${esc(lead)}</p></div></div>${body}`);
    out[`${slug}/index.html`] = p;
  }
  out['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', ...Object.values(PATHS).map(([s]) => `${s}/`)].map((u) => `<url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`;
  out['robots.txt'] = `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`;
  out['404.html'] = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Page not found | ${NAME}</title><link rel="icon" href="${SITE}icons/icon.svg">
<link rel="stylesheet" href="${SITE}css/style.css"></head>
<body><main><div class="top"><div class="band"><h1>Page not found</h1><p>That page does not exist, or the link has a mistake in it.</p></div></div><div class="band"><p class="row"><a class="btn main" href="${SITE}">Go to the front page</a><a class="btn" href="${SITE}${PATHS.all[0]}/">Show all converters</a></p></div></main></body></html>
`;
  return out;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const files = await build(); for (const [f, text] of Object.entries(files)) { const u = new URL(f, root); await mkdir(new URL('.', u), { recursive: true }); await writeFile(u, text); } console.log(`${Object.keys(files).length} files written`);
}
