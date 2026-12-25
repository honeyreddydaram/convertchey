import { CATEGORIES, TOOLS, toolById } from './registry.js';
import { BASE, PATHS, href, pageOf, oldLink } from './paths.js';
import { search, quickAnswer } from './search.js';
import { ruler, heading } from './ruler.js';
import { h, sayLater, message, say } from './ui.js';

const NAME = 'ConvertChey';
const main = document.getElementById('main');
let cleanup = null, turn = 0, first = true;

const toolLink = (t) => h('a', { href: href(t.id) }, t.title);
const recentKey = 'converter-recent';
const recent = () => { try { return (JSON.parse(localStorage.getItem(recentKey)) || []).map(toolById).filter(Boolean); } catch { return []; } };
const remember = (id) => { try { localStorage.setItem(recentKey, JSON.stringify([id, ...recent().map((t) => t.id).filter((x) => x !== id)].slice(0, 6))); } catch { /* storage is off */ } };

function directory() {
  const last = recent();
  return h('div', { class: 'directory' },
    last.length > 0 && h('section', {}, h('h2', {}, 'Used recently'), h('ul', {}, last.map((t) => h('li', {}, toolLink(t))))),
    CATEGORIES.map((c) => h('section', {}, h('h2', {}, h('a', { href: href(`c/${c.id}`) }, c.title)),
      h('ul', {}, TOOLS.filter((t) => t.cat === c.id).map((t) => h('li', {}, toolLink(t)))))));
}

function home(query = '') {
  const [title, still] = heading(), [rule, stop] = ruler();
  const box = h('input', { type: 'search', id: 'search', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'go', placeholder: '5 km to miles, HEIC to JPG', value: query, oninput: () => go() });
  const answer = h('div', { class: 'quick' }), results = h('div');
  const full = h('div', { class: 'row start' }, h('a', { class: 'btn main', href: href('all') }, `Show all ${TOOLS.length} converters`), h('a', { class: 'btn', href: href('compare') }, toolById('compare').title));
  function go() {
    const q = box.value.trim();
    try { history.replaceState(null, '', href('', q ? { q } : {})); } catch { /* not allowed here */ }
    answer.replaceChildren(); results.replaceChildren();
    if (!q) { answer.append(full); return; }
    const a = quickAnswer(q), hits = search(q);
    if (a && !hits.length) hits.push({ tool: toolById(a.id), label: a.title, href: a.href });
    if (a) {
      answer.append(h('a', { href: a.href }, h('span', {}, `${a.left} ${a.money ? 'to' : '='} `), h('strong', {}, a.right), h('span', { class: 'go' }, a.money ? 'See today’s rate' : `Open ${a.title}`)));
    }
    const n = hits.length;
    if (n) results.append(h('h2', {}, `${n} converter${n === 1 ? '' : 's'} found`), h('ul', { class: 'hits' }, hits.map((x) => h('li', {}, h('a', { href: x.href }, x.label), h('p', {}, x.tool.desc)))));
    else if (!a) results.append(h('h2', {}, `Nothing found for “${q}”`), h('p', {}, 'Try a file type such as PDF, a unit such as litres, or look through the full list.'), h('a', { class: 'btn', href: href('all') }, 'Show all converters'));
    sayLater(`${a && !a.money ? `${a.left} equals ${a.right}. ` : ''}${n || 'No'} converter${n === 1 ? '' : 's'} found.`);
  }
  const form = h('form', { role: 'search', onsubmit: (e) => { e.preventDefault(); const l = answer.querySelector('a') || results.querySelector('.hits a'); if (box.value.trim() && l) open(l.href); } },
    h('label', { for: 'search', class: 'sr' }, 'What do you want to convert?'), h('div', { class: 'searchrow' }, box, h('button', { type: 'submit', class: 'btn main' }, 'Go')));
  main.append(h('div', { class: 'hero' }, h('div', { class: 'band' }, title, form, answer, results), rule));
  go();
  return () => { stop(); still(); };
}

const crumbs = (...items) => h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('ol', {}, [['Home', href()], ...(items[0] ? [['All converters', href('all')], ...items.filter((x) => x.length)] : [])].map(([t, u]) => h('li', {}, h('a', { href: u }, t)))));
const head = (title, desc, ...trail) => h('div', { class: 'top' }, h('div', { class: 'band' }, crumbs(...trail), h('h1', { tabindex: '-1' }, title), h('p', {}, desc)));

function all() {
  main.append(head('All converters', `${TOOLS.length} converters in ${CATEGORIES.length} groups. Choose one to open it.`), h('div', { class: 'band' }, directory()));
}
function category(c) {
  main.append(head(c.title, c.desc, []), h('div', { class: 'band' }, h('ul', { class: 'hits' }, TOOLS.filter((t) => t.cat === c.id).map((t) => h('li', {}, toolLink(t), h('p', {}, t.desc))))));
}

async function tool(t, params, me) {
  const c = CATEGORIES.find((x) => x.id === t.cat);
  const help = h('div', { class: 'band' }), work = h('div', { class: 'work' }, h('p', { class: 'status loading' }, 'Loading…'));
  main.append(head(t.title, t.desc, [c.title, href(`c/${c.id}`)]), h('div', { class: 'band layout' }, work,
    h('nav', { class: 'side-nav', 'aria-labelledby': 'more' }, h('h2', { id: 'more' }, `More in ${c.title.toLowerCase()}`), h('ul', {}, TOOLS.filter((x) => x.cat === t.cat).map((x) => h('li', {}, h('a', { href: href(x.id), 'aria-current': x === t ? 'page' : null }, x.title)))))), help);
  import('./pages.js').then((p) => { if (me === turn) help.innerHTML = p.about(t); }).catch(() => {}); // our own fixed text
  remember(t.id);
  try {
    const m = await t.load();
    if (me !== turn) return;
    work.replaceChildren();
    const off = m.default(work, t, params);
    if (typeof off === 'function') cleanup = off;
  } catch (e) {
    if (me !== turn) return;
    console.error(e);
    work.replaceChildren(h('p', { class: 'status bad', role: 'alert' }, 'This converter could not be loaded. Check your internet connection. ', message(e)), h('button', { type: 'button', class: 'btn', onclick: () => location.reload() }, 'Try again'));
  }
}

function route() {
  const me = ++turn;
  const old = oldLink(location.hash); if (old) history.replaceState(null, '', old);
  const path = location.hash.startsWith('#/') ? null : pageOf(location.pathname), params = new URLSearchParams(location.search);
  cleanup?.(); cleanup = null; main.replaceChildren(); document.querySelectorAll('dialog').forEach((d) => d.close());
  const cat = path?.startsWith('c/') && CATEGORIES.find((c) => c.id === path.slice(2)), t = toolById(path);
  let title = `${NAME}: free all-in-one converter`;
  if (path === '') cleanup = home(params.get('q') || '');
  else if (path === 'all') { all(); title = `${PATHS.all[1]} | ${NAME}`; } else if (cat) { category(cat); title = `${PATHS[path][1]} | ${NAME}`; } else if (t) { tool(t, params, me); title = `${PATHS[path][1]} | ${NAME}`; } else {
    main.append(head('Page not found', 'That converter does not exist, or the link has a mistake in it.'), h('div', { class: 'band' }, directory())); title = `Page not found | ${NAME}`;
  }
  document.title = title; document.body.classList.toggle('front', path === '');
  const here = path === 'all' ? 'all' : cat ? cat.id : t?.cat;
  document.querySelectorAll('#menu a').forEach((a) => (a.dataset.cat === here ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  menu(false);
  if (!first) { window.scrollTo(0, 0); main.querySelector('h1').focus({ preventScroll: true }); }
  first = false;
}

const menuBtn = document.getElementById('menu-btn');
const menu = (open) => { menuBtn.setAttribute('aria-expanded', open); document.getElementById('menu').classList.toggle('open', open); };
document.getElementById('menu').append(h('ul', {}, h('li', {}, h('a', { href: href('all'), 'data-cat': 'all' }, 'All converters')), CATEGORIES.map((c) => h('li', {}, h('a', { href: href(`c/${c.id}`), 'data-cat': c.id }, c.title)))));
menuBtn.addEventListener('click', () => menu(menuBtn.getAttribute('aria-expanded') !== 'true'));
for (const n of ['pointerdown', 'focusin']) document.addEventListener(n, (e) => { if (menuBtn.getAttribute('aria-expanded') === 'true' && !e.target.closest('#menu, #menu-btn')) menu(false); });
document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); main.scrollIntoView(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menuBtn.getAttribute('aria-expanded') === 'true') { menu(false); menuBtn.focus(); }
});
const toSearch = () => { const s = document.getElementById('search'); if (s) s.focus(); else { open(BASE); setTimeout(() => document.getElementById('search')?.focus(), 50); } };
document.getElementById('find').addEventListener('click', toSearch);
function open(url) { if (url !== location.href) history.pushState(null, '', url); route(); }
document.addEventListener('click', (e) => { // links inside the site open without loading everything again
  const a = e.target.closest?.('a[href]'); if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download') || a.origin !== location.origin || a.hash || pageOf(a.pathname) === null) return;
  e.preventDefault(); open(a.href);
});
addEventListener('popstate', route);
route();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register(`${BASE}sw.js`).catch(() => {});
addEventListener('offline', () => say('You are offline. Converters you have already opened still work.'));
