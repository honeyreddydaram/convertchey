// Lets the site work offline. The newest version always wins when there is internet;
// the saved copy is used only when there is none. Library files never change, so they come from the copy first.
const CACHE = 'converter-v5'; // change this name after updating anything in vendor/
const CORE = ['./', 'index.html', 'css/style.css', 'manifest.webmanifest', 'icons/icon.svg', 'js/app.js', 'js/ruler.js', 'js/registry.js', 'js/paths.js', 'js/pages.js', 'js/search.js', 'js/ui.js', 'js/lib/units.js', 'js/lib/numbers.js', 'js/lib/text.js', 'js/lib/data.js', 'js/lib/color.js', 'js/lib/time.js', 'js/lib/html.js', 'js/lib/docx.js', 'js/lib/imagefile.js',
  'js/tools/units.js', 'js/tools/text.js', 'js/tools/time.js', 'js/tools/colour.js', 'js/tools/currency.js', 'js/tools/files.js', 'js/tools/media.js', 'js/tools/cad.js', 'js/tools/slides.js', 'js/tools/compare.js', 'js/tools/size.js', 'js/lib/scene.js', 'js/lib/diff.js', 'js/lib/viewer.js', 'js/lib/cad-diff.js', 'js/lib/slides.js', 'js/lib/watermark.js', 'js/lib/qpdf-worker.js', 'js/lib/cad.js', 'js/lib/cad-worker.js', 'js/lib/sketch.js', 'vendor/fonts/barlow-latin-400-normal.woff2', 'vendor/fonts/barlow-latin-600-normal.woff2', 'vendor/fonts/barlow-semi-condensed-latin-700-normal.woff2'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('converter-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  const save = async (r) => { if (r.status === 200) { const c = await caches.open(CACHE); await c.put(e.request, r.clone()).catch(() => {}); } return r; };
  const old = () => caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true }));
  if (e.request.mode === 'navigate') { // a page that was never opened before still works offline: the front page takes over
    e.respondWith(fetch(e.request).then(async (r) => { if (r.status === 200) await caches.open(CACHE).then((c) => c.put(u.origin + u.pathname, r.clone())).catch(() => {}); return r; }).catch(async () => (await old()) || Response.redirect(`${self.registration.scope}#/${u.pathname.slice(new URL(self.registration.scope).pathname.length)}${u.search}`)));
    return;
  }
  e.respondWith(u.pathname.includes('/vendor/') ? old().then((r) => r || fetch(e.request).then(save)) : fetch(e.request).then(save).catch(async () => (await old()) || Response.error()));
});
