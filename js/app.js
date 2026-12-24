import { CATEGORIES, TOOLS, toolById } from './registry.js';
import { search, quickAnswer } from './search.js';
import { h, sayLater, message, say } from './ui.js';

const NAME = 'ConvertChey';
const main = document.getElementById('main');
let cleanup = null, turn = 0, first = true;

const toolLink = (t) => h('a', { href: `#/${t.id}` }, t.title);
const recentKey = 'converter-recent';
const recent = () => { try { return (JSON.parse(localStorage.getItem(recentKey)) || []).map(toolById).filter(Boolean); } catch { return []; } };
const remember = (id) => { try { localStorage.setItem(recentKey, JSON.stringify([id, ...recent().map((t) => t.id).filter((x) => x !== id)].slice(0, 6))); } catch { /* storage is off */ } };

/* The ruler across the front page: inches above, centimetres below, one pointer.
   It is longer than the screen. Holding the pointer near an edge slides the ruler along. */
function ruler() {
  const MAX = 200, PAD = 20, EDGE = 56, H = 168, FASTEST = 1800; // cm, px, px, px, px per second
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('aria-hidden', 'true');
  const tag = h('output', { class: 'tag' }), needle = h('div', { class: 'needle', 'aria-hidden': 'true' });
  const slider = h('input', { type: 'range', min: 0, max: MAX, step: 0.1, value: 10, 'aria-label': 'Compare centimetres and inches', oninput: () => { reveal(); show(); } });
  const el = h('div', { class: 'ruler' }, svg, needle, tag, slider);
  let k = 40, W = 0, off = 0, held = null, frame = 0, last = 0;
  const pan = (to) => { off = Math.min(Math.max(0, to), Math.max(0, MAX * k + 2 * PAD - W)); };
  const reveal = () => { const x = PAD + slider.value * k; if (x - off < EDGE) pan(x - EDGE); else if (x - off > W - EDGE) pan(x - W + EDGE); };
  function show() {
    const cm = +slider.value, text = `${cm.toFixed(1)} cm = ${(cm / 2.54).toFixed(2)} in`, x = PAD + cm * k - off;
    tag.textContent = text; slider.setAttribute('aria-valuetext', text);
    svg.style.transform = `translateX(${-off}px)`;
    needle.style.transform = `translateX(${x}px)`;
    tag.style.transform = `translateX(${Math.min(Math.max(x - tag.offsetWidth / 2, 8), W - tag.offsetWidth - 8)}px)`;
  }
  function draw() {
    if (!el.clientWidth) return;
    W = el.clientWidth; k = Math.max(34, Math.min(46, W / 28));
    let d = '', t = '';
    for (let i = 0; i <= MAX * 10; i++) { const x = (PAD + i * k / 10).toFixed(1), l = i % 10 ? (i % 5 ? 14 : 22) : 34; d += `M${x} ${H}v${-l}`; if (i % 10 === 0) t += `<text${i >= 1000 && k < 42 ? ' class="tight"' : ''} x="${x}" y="${H - 42}">${i / 10}</text>`; }
    const s = k * 2.54 / 16;
    for (let i = 0; i * s <= MAX * k; i++) { const x = (PAD + i * s).toFixed(1), l = i % 16 ? (i % 8 ? (i % 4 ? 10 : 16) : 24) : 36; d += `M${x} 0v${l}`; if (i % 16 === 0) t += `<text class="inch" x="${x}" y="60">${i / 16}</text>`; }
    svg.setAttribute('viewBox', `0 0 ${MAX * k + 2 * PAD} ${H}`); svg.style.width = `${MAX * k + 2 * PAD}px`; svg.innerHTML = `<path d="${d}"/>${t}`;
    pan(off); reveal(); show();
  }
  const follow = () => { slider.value = (held + off - PAD) / k; show(); };
  function slide(now) { // runs only while the pointer is held
    const dt = Math.min(0.05, (now - last) / 1000), left = EDGE - held, right = held - (W - EDGE); last = now;
    const push = right > 0 ? right : left > 0 ? -left : 0;
    if (push) { pan(off + Math.max(-1, Math.min(1, push / EDGE)) * FASTEST * dt); follow(); }
    frame = requestAnimationFrame(slide);
  }
  const at = (e) => { held = Math.min(Math.max(0, e.clientX - el.getBoundingClientRect().left), W); };
  const drop = () => { held = null; cancelAnimationFrame(frame); };
  el.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); drop(); el.classList.add('byhand'); el.setPointerCapture(e.pointerId); slider.focus({ preventScroll: true }); at(e); follow(); last = performance.now(); frame = requestAnimationFrame(slide); });
  el.addEventListener('pointermove', (e) => { if (held !== null) { at(e); follow(); } });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, drop);
  slider.addEventListener('keydown', () => el.classList.remove('byhand')); // the focus frame is for keyboard use
  const ro = new ResizeObserver(draw); ro.observe(el); document.fonts?.ready.then(draw);
  return [el, () => { ro.disconnect(); drop(); }];
}

function directory() {
  const last = recent();
  return h('div', { class: 'directory' },
    last.length > 0 && h('section', {}, h('h2', {}, 'Used recently'), h('ul', {}, last.map((t) => h('li', {}, toolLink(t))))),
    CATEGORIES.map((c) => h('section', {}, h('h2', {}, h('a', { href: `#/c/${c.id}` }, c.title)),
      h('ul', {}, TOOLS.filter((t) => t.cat === c.id).map((t) => h('li', {}, toolLink(t)))))));
}

function home(query = '') {
  const [rule, stop] = ruler();
  const box = h('input', { type: 'search', id: 'search', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'go', placeholder: '5 km to miles, HEIC to JPG', value: query, oninput: () => go() });
  const answer = h('div', { class: 'quick' }), results = h('div');
  const full = h('div', { class: 'row start' }, h('a', { class: 'btn main', href: '#/all' }, `Show all ${TOOLS.length} converters`), h('a', { class: 'btn', href: '#/compare' }, toolById('compare').title));
  function go() {
    const q = box.value.trim();
    try { history.replaceState(null, '', q ? `#/?q=${encodeURIComponent(q)}` : '#/'); } catch { /* not allowed here */ }
    answer.replaceChildren(); results.replaceChildren();
    if (!q) { answer.append(full); return; }
    const a = quickAnswer(q), hits = search(q);
    if (a && !hits.length) hits.push({ tool: toolById(a.id), label: a.title, href: a.href });
    if (a) {
      answer.append(h('a', { href: a.href }, h('span', {}, `${a.left} ${a.money ? 'to' : '='} `), h('strong', {}, a.right), h('span', { class: 'go' }, a.money ? 'See today’s rate' : `Open ${a.title}`)));
    }
    const n = hits.length;
    if (n) results.append(h('h2', {}, `${n} converter${n === 1 ? '' : 's'} found`), h('ul', { class: 'hits' }, hits.map((x) => h('li', {}, h('a', { href: x.href }, x.label), h('p', {}, x.tool.desc)))));
    else if (!a) results.append(h('h2', {}, `Nothing found for “${q}”`), h('p', {}, 'Try a file type such as PDF, a unit such as litres, or look through the full list.'), h('a', { class: 'btn', href: '#/all' }, 'Show all converters'));
    sayLater(`${a && !a.money ? `${a.left} equals ${a.right}. ` : ''}${n || 'No'} converter${n === 1 ? '' : 's'} found.`);
  }
  const form = h('form', { role: 'search', onsubmit: (e) => { e.preventDefault(); const l = answer.querySelector('a') || results.querySelector('.hits a'); if (box.value.trim() && l) location.hash = l.getAttribute('href'); } },
    h('label', { for: 'search', class: 'sr' }, 'What do you want to convert?'), h('div', { class: 'searchrow' }, box, h('button', { type: 'submit', class: 'btn main' }, 'Go')));
  main.append(h('div', { class: 'hero' }, h('div', { class: 'band' }, h('h1', { tabindex: '-1' }, 'Convert anything'), form, answer, results), rule));
  go();
  return stop;
}

const crumbs = (...items) => h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('ol', {}, [['Home', '#/'], ...(items[0] ? [['All converters', '#/all'], ...items.filter((x) => x.length)] : [])].map(([t, u]) => h('li', {}, h('a', { href: u }, t)))));
const head = (title, desc, ...trail) => h('div', { class: 'top' }, h('div', { class: 'band' }, crumbs(...trail), h('h1', { tabindex: '-1' }, title), h('p', {}, desc)));

function all() {
  main.append(head('All converters', `${TOOLS.length} converters in ${CATEGORIES.length} groups. Choose one to open it.`), h('div', { class: 'band' }, directory()));
}
function category(c) {
  main.append(head(c.title, c.desc, []), h('div', { class: 'band' }, h('ul', { class: 'hits' }, TOOLS.filter((t) => t.cat === c.id).map((t) => h('li', {}, toolLink(t), h('p', {}, t.desc))))));
}

async function tool(t, params, me) {
  const c = CATEGORIES.find((x) => x.id === t.cat);
  const work = h('div', { class: 'work' }, h('p', { class: 'status loading' }, 'Loading…'));
  main.append(head(t.title, t.desc, [c.title, `#/c/${c.id}`]), h('div', { class: 'band layout' }, work,
    h('nav', { class: 'side-nav', 'aria-labelledby': 'more' }, h('h2', { id: 'more' }, `More in ${c.title.toLowerCase()}`), h('ul', {}, TOOLS.filter((x) => x.cat === t.cat).map((x) => h('li', {}, h('a', { href: `#/${x.id}`, 'aria-current': x === t ? 'page' : null }, x.title)))))));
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
  const [path, q = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const params = new URLSearchParams(q);
  cleanup?.(); cleanup = null; main.replaceChildren(); document.querySelectorAll('dialog').forEach((d) => d.close());
  const cat = path.startsWith('c/') && CATEGORIES.find((c) => c.id === path.slice(2)), t = toolById(path);
  let title = NAME;
  if (!path) cleanup = home(params.get('q') || '');
  else if (path === 'all') { all(); title = `All converters | ${NAME}`; } else if (cat) { category(cat); title = `${cat.title} | ${NAME}`; } else if (t) { tool(t, params, me); title = `${t.title} converter | ${NAME}`.replace(/converter converter/i, 'converter'); } else {
    main.append(head('Page not found', 'That converter does not exist, or the link has a mistake in it.'), h('div', { class: 'band' }, directory())); title = `Page not found | ${NAME}`;
  }
  document.title = title; document.body.classList.toggle('front', !path);
  const here = path === 'all' ? 'all' : cat ? cat.id : t?.cat;
  document.querySelectorAll('#menu a').forEach((a) => (a.dataset.cat === here ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  menu(false);
  if (!first) { window.scrollTo(0, 0); main.querySelector('h1').focus({ preventScroll: true }); }
  first = false;
}

const menuBtn = document.getElementById('menu-btn');
const menu = (open) => { menuBtn.setAttribute('aria-expanded', open); document.getElementById('menu').classList.toggle('open', open); };
document.getElementById('menu').append(h('ul', {}, h('li', {}, h('a', { href: '#/all', 'data-cat': 'all' }, 'All converters')), CATEGORIES.map((c) => h('li', {}, h('a', { href: `#/c/${c.id}`, 'data-cat': c.id }, c.title)))));
menuBtn.addEventListener('click', () => menu(menuBtn.getAttribute('aria-expanded') !== 'true'));
for (const n of ['pointerdown', 'focusin']) document.addEventListener(n, (e) => { if (menuBtn.getAttribute('aria-expanded') === 'true' && !e.target.closest('#menu, #menu-btn')) menu(false); });
document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); main.scrollIntoView(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menuBtn.getAttribute('aria-expanded') === 'true') { menu(false); menuBtn.focus(); }
});
const toSearch = () => { const s = document.getElementById('search'); if (s) s.focus(); else { location.hash = '#/'; setTimeout(() => document.getElementById('search')?.focus(), 50); } };
document.getElementById('find').addEventListener('click', toSearch);
addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
addEventListener('offline', () => say('You are offline. Converters you have already opened still work.'));
