// Small building blocks shared by every converter.

let uid = 0;
export const newId = (p = 'f') => `${p}${++uid}`;

// h('p', {class: 'x', onclick: f}, 'text', node). Text is always inserted as text, never as HTML.
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k in el && !['list', 'form', 'type', 'role'].includes(k) && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k === 'className' ? 'class' : k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}

export function field(label, control, hint) {
  control.id ||= newId();
  const hintId = hint && control.id + '-hint';
  if (hint) control.setAttribute('aria-describedby', hintId);
  return h('div', { class: 'field' }, h('label', { for: control.id }, label), control, hint && h('p', { class: 'hint', id: hintId }, hint));
}

export function select(options, value, onchange) {
  const el = h('select', { onchange });
  for (const o of options) {
    const [v, t] = Array.isArray(o) ? o : [o, o];
    el.append(h('option', { value: v }, t));
  }
  if (value !== undefined && options.some((o) => String(Array.isArray(o) ? o[0] : o) === String(value))) el.value = value;
  return el;
}

const live = () => document.getElementById('live');
let sayTimer;
export function say(text) { // read out by screen readers, not shown
  clearTimeout(sayTimer);
  live().textContent = '';
  sayTimer = setTimeout(() => { live().textContent = text; }, 60);
}
let laterTimer;
export function sayLater(text) { clearTimeout(laterTimer); laterTimer = setTimeout(() => say(text), 900); }

export async function copy(text, what = 'Copied') {
  try { await navigator.clipboard.writeText(text); } catch {
    const t = h('textarea', { style: 'position:fixed;opacity:0' });
    t.value = text; document.body.append(t);
    const back = document.activeElement;
    t.select(); const ok = document.execCommand('copy'); t.remove(); back?.focus();
    if (!ok) { toast('Your browser blocked copying. Select the text and copy it yourself.'); return; }
  }
  toast(what);
}
let toastTimer;
export function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text; t.hidden = false; say(text);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}
export const copyButton = (get, label = 'Copy', aria) => h('button', { type: 'button', class: 'btn', 'aria-label': aria, onclick: () => copy(get()) }, label);

export const safeName = (n) => n.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/^\.+/, '') || 'file';
export const baseName = (n) => n.replace(/\.[^.]+$/, '') || n;
export const ext = (n) => (n.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
export function size(n) {
  for (const u of ['bytes', 'kB', 'MB']) { if (n < 1000) return `${u === 'bytes' ? n : n < 10 ? n.toFixed(1) : Math.round(n)} ${u}`; n /= 1000; }
  return `${n.toFixed(1)} GB`;
}
export function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: safeName(name) });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export const textBlob = (t, type = 'text/plain') => new Blob([t], { type: type + ';charset=utf-8' });

export function status() { // a visible message that is also announced
  const el = h('p', { class: 'status', role: 'status' });
  return { el, set(text, bad) { el.textContent = text; el.classList.toggle('bad', !!bad); } };
}
export const message = (e) => (e?.name === 'NotReadableError' || e?.name === 'NotFoundError' ? 'The file could not be read. It may have been moved or changed. Choose it again.' : e?.message || String(e));

export const notes = (...items) => h('section', { class: 'notes' }, h('h2', {}, 'Good to know'), h('ul', {}, items.map((i) => h('li', {}, i))));

/* Two text boxes: type on the left, get the result on the right.
   cfg: { from:[[id,name]], to:[[id,name]], start:{from,to,text}, run(text, from, to, opts) -> string (may be async),
          controls:[nodes], file(to) -> [name, mime], open: accept string, extra(output) -> node, inLabel, outLabel, outText } */
export function textTool(root, cfg, params) {
  const st = status();
  const from = cfg.from && select(cfg.from, params.get('from') ?? cfg.start.from, () => go());
  const to = cfg.to && select(cfg.to, params.get('to') ?? cfg.start.to, () => go());
  const input = h('textarea', { rows: 10, spellcheck: 'false', oninput: () => go() });
  input.value = cfg.start.text ?? '';
  const output = h('textarea', { rows: 10, readOnly: true, spellcheck: 'false' });
  const buttons = [
    copyButton(() => output.value, 'Copy result'),
    cfg.file && h('button', { type: 'button', class: 'btn', onclick: () => { const [n, t] = cfg.file(to?.value); save(textBlob(output.value, t), n); } }, 'Download'),
  ];
  let turn = 0;
  async function go() {
    const me = ++turn;
    try {
      const r = input.value ? await cfg.run(input.value, from?.value, to?.value) : '';
      if (me !== turn) return;
      output.value = r; st.set(''); input.removeAttribute('aria-invalid');
    } catch (e) {
      if (me !== turn) return;
      output.value = ''; st.set(message(e), true); input.setAttribute('aria-invalid', 'true');
    }
    for (const b of buttons) if (b) b.disabled = !output.value;
    cfg.after?.(output.value, input.value);
  }
  const pick = cfg.open && h('input', { type: 'file', class: 'sr', accept: cfg.open, tabindex: '-1', 'aria-hidden': 'true', onchange: async () => {
    const f = pick.files[0]; if (!f) return;
    try {
      input.value = await f.text();
      const guess = cfg.detect?.(ext(f.name)); if (guess && from) from.value = guess;
      go();
    } catch (e) { st.set(message(e), true); }
    pick.value = '';
  } });
  const swap = from && to && !cfg.noSwap && h('button', { type: 'button', class: 'btn swap', onclick: () => {
    if (![...from.options].some((o) => o.value === to.value) || ![...to.options].some((o) => o.value === from.value)) return;
    const f = from.value; from.value = to.value; to.value = f;
    if (output.value) input.value = output.value;
    go(); say('Swapped');
  } }, 'Swap');
  root.append(h('div', { class: 'panes' },
    h('section', { class: 'pane', 'aria-label': 'From' },
      h('div', { class: 'row' }, from && field('From', from), pick && [pick, h('button', { type: 'button', class: 'btn', onclick: () => pick.click() }, 'Open a file')],
        h('button', { type: 'button', class: 'btn', onclick: () => { input.value = ''; go(); input.focus(); } }, 'Clear')),
      field(cfg.inLabel || 'Your text', input)),
    h('section', { class: 'pane', 'aria-label': 'To' },
      h('div', { class: 'row' }, to && field('To', to), swap, cfg.controls),
      field(cfg.outLabel || 'Result', output),
      h('div', { class: 'row' }, buttons))),
  st.el);
  go();
  return { go, input, output, from, to };
}

/* Choose files, set options, convert, download.
   cfg: { accept, multiple, exts:[...], what:'pictures', options:[{id,label,type,options,value,hint,show(values)}], action:'Convert',
          run(files, values, {progress, signal, note}) -> [{name, blob, text?}], order:bool, stay:bool } */
export function fileTool(root, cfg, params) {
  const st = status();
  let files = [], job = null, urls = [];
  const pick = h('input', { type: 'file', class: 'sr', multiple: !!cfg.multiple, accept: cfg.accept, onchange: () => { add([...pick.files]); pick.value = ''; } });
  pick.id = newId();
  const drop = h('label', { class: 'drop', for: pick.id }, h('strong', {}, cfg.multiple ? 'Choose files' : 'Choose a file'), h('span', {}, `or drop ${cfg.multiple ? 'them' : 'it'} here. ${cfg.what}`));
  const list = h('ol', { class: 'files', 'aria-label': 'Chosen files' });
  const opts = h('div', { class: 'options' });
  const goBtn = h('button', { type: 'button', class: 'btn main', onclick: start }, cfg.action || 'Convert');
  const stop = h('button', { type: 'button', class: 'btn', hidden: true, onclick: () => job?.abort() }, 'Cancel');
  const bar = h('progress', { max: 1, value: 0, hidden: true, 'aria-label': 'Progress' });
  const out = h('section', { class: 'results', hidden: true });

  const controls = {};
  for (const o of cfg.options || []) {
    const preset = params.get(o.id);
    const el = o.type === 'select' ? select(o.options, o.alias?.[preset] ?? preset ?? o.value) : h('input', { type: o.type || 'text', inputmode: o.mode, min: o.min, max: o.max, step: o.step, placeholder: o.placeholder, autocomplete: 'off' });
    if (o.type !== 'select') { if (o.type === 'checkbox') el.checked = !!o.value; else el.value = o.value ?? ''; }
    let label = o.label, wrap;
    if (o.type === 'checkbox') { el.id = newId(); wrap = h('div', { class: 'field check' }, el, h('label', { for: el.id }, label)); } else wrap = field(label, el, o.hint);
    if (o.type === 'range') {
      const v = h('output', { for: el.id }, el.value + (o.unit || ''));
      el.addEventListener('input', () => { v.textContent = el.value + (o.unit || ''); }); wrap.querySelector('label').append(' ', v);
    }
    el.addEventListener('change', () => { sync(); if (!out.hidden) st.set('Settings changed. Convert again to use them.'); });
    controls[o.id] = { el, wrap, o }; opts.append(wrap);
  }
  const values = () => Object.fromEntries(Object.entries(controls).map(([k, c]) => [k, c.el.type === 'checkbox' ? c.el.checked : c.el.value]));
  function sync() { const v = values(); for (const c of Object.values(controls)) c.wrap.hidden = c.o.show ? !c.o.show(v) : false; }

  function add(more) {
    if (job) return;
    const ok = more.filter((f) => !cfg.exts || cfg.exts.includes(ext(f.name)) || cfg.mime?.test(f.type));
    const bad = more.filter((f) => !ok.includes(f));
    if (ok.length) files = cfg.multiple ? [...files, ...ok] : [ok[0]];
    clearOut(); draw();
    st.set([bad.length && `Can't use ${bad.map((f) => f.name).join(', ')} here. This converter takes ${cfg.exts.map((e) => e.toUpperCase()).join(', ')}.`,
      !cfg.multiple && ok.length > 1 && 'Only the first file was added.', ok.length && !bad.length && (files.length === 1 ? `${files[0].name} is ready.` : `${files.length} files are ready.`)].filter(Boolean).join(' '), bad.length);
  }
  const move = (i, d) => { const f = files.splice(i, 1)[0]; files.splice(i + d, 0, f); clearOut(); draw(); const b = list.children[i + d].querySelector(d < 0 ? '.up' : '.down'); (b.disabled ? list.children[i + d].querySelector('button:not(:disabled)') : b).focus(); say(`${f.name} is now number ${i + d + 1}`); };
  function draw() {
    list.replaceChildren(...files.map((f, i) => h('li', {}, h('span', { class: 'name' }, f.name), h('span', { class: 'size' }, size(f.size)),
      cfg.order && files.length > 1 && [h('button', { type: 'button', class: 'btn small up', disabled: i === 0, 'aria-label': `Move ${f.name} up`, onclick: () => move(i, -1) }, 'Up'),
        h('button', { type: 'button', class: 'btn small down', disabled: i === files.length - 1, 'aria-label': `Move ${f.name} down`, onclick: () => move(i, 1) }, 'Down')],
      h('button', { type: 'button', class: 'btn small', 'aria-label': `Remove ${f.name}`, onclick: () => { files.splice(i, 1); clearOut(); draw(); say(`${f.name} removed`); (list.querySelector('button') || pick).focus(); } }, 'Remove'))));
    list.hidden = !files.length; goBtn.disabled = files.length < (cfg.min || 1) || !!job;
  }
  function clearOut() { urls.forEach(URL.revokeObjectURL); urls = []; out.replaceChildren(); out.hidden = true; }

  async function start() {
    clearOut(); job = new AbortController(); const mine = job;
    const remarks = [];
    stop.hidden = bar.hidden = false; bar.removeAttribute('value'); goBtn.disabled = true; list.inert = true; drop.inert = true; pick.disabled = true; stop.focus();
    st.set('Working…');
    try {
      const res = await cfg.run([...files], values(), {
        signal: mine.signal, note: (t) => { if (!remarks.includes(t)) remarks.push(t); },
        progress: (p, t) => { if (!mine.signal.aborted) { bar.value = Math.min(1, Math.max(0, p)); if (t) st.set(t); } },
      });
      if (mine.signal.aborted) throw new DOMException('', 'AbortError');
      show(res, remarks);
    } catch (e) {
      if (mine.signal.aborted) st.set('Cancelled.'); else { console.warn(e); st.set(message(e), true); }
    }
    job = null; stop.hidden = bar.hidden = true; list.inert = false; drop.inert = false; pick.disabled = false; draw();
    if (document.activeElement === document.body || document.activeElement === stop) (out.hidden ? goBtn : out.querySelector('h2')).focus();
  }
  function show(res, remarks) {
    if (!res.length) { st.set(remarks.join(' ') || 'Done.', false); return; }
    const used = new Set();
    for (const r of res) { let n = safeName(r.name), i = 2; while (used.has(n.toLowerCase())) n = safeName(r.name).replace(/(\.[^.]+)?$/, (e) => ` (${i++})${e}`).trim(); used.add(n.toLowerCase()); r.name = n; }
    const before = files.reduce((a, f) => a + f.size, 0), after = res.reduce((a, r) => a + r.blob.size, 0);
    out.append(h('h2', { tabindex: '-1' }, res.length === 1 ? 'Your file is ready' : `${res.length} files are ready`));
    if (cfg.compare) out.append(h('p', {}, `${size(before)} before, ${size(after)} after${after < before ? `, ${Math.round((1 - after / before) * 100)}% smaller` : ''}.`));
    if (res.length > 1) {
      out.append(h('button', { type: 'button', class: 'btn main', onclick: async () => {
        const { zip } = await import('../vendor/fflate/browser.js');
        const o = {}; for (const r of res) o[r.name] = new Uint8Array(await r.blob.arrayBuffer());
        zip(o, { level: 0 }, (e, d) => (e ? toast(message(e)) : save(new Blob([d], { type: 'application/zip' }), 'converted.zip')));
      } }, 'Download all as ZIP'));
    }
    out.append(h('ul', { class: 'files' }, res.map((r) => {
      const url = URL.createObjectURL(r.blob); urls.push(url);
      const pic = !r.pictures && /^image\//.test(r.blob.type) && res.length <= 60;
      return h('li', {}, pic && h('img', { src: url, alt: '', loading: 'lazy' }), h('span', { class: 'name' }, r.name), h('span', { class: 'size' }, size(r.blob.size)),
        h('a', { class: res.length === 1 ? 'btn main' : 'btn', href: url, download: r.name, 'aria-label': `Download ${r.name}` }, 'Download'),
        /^(audio|video)\//.test(r.blob.type) && h(r.blob.type.split('/')[0], { controls: true, src: url, preload: 'metadata', 'aria-label': `Preview of ${r.name}` }),
        r.pictures && h('div', { class: 'pictures' }, r.pictures.map(([t, b]) => { const u = URL.createObjectURL(b); urls.push(u); return h('figure', {}, h('img', { src: u, alt: t }), h('figcaption', {}, t)); })),
        r.text !== undefined && h('div', { class: 'preview' }, field(`Text of ${r.name}`, h('textarea', { readOnly: true, rows: 8, value: r.text.slice(0, 200000) })), copyButton(() => r.text, 'Copy text')));
    })));
    out.hidden = false; st.set(['Done.', ...remarks].join(' '));
  }

  const onDrop = (e) => { if (![...(e.dataTransfer?.types || [])].includes('Files')) return; e.preventDefault(); drop.classList.toggle('over', e.type === 'dragover'); if (e.type === 'drop') add([...e.dataTransfer.files]); };
  const onPaste = (e) => { if (/^(textarea|input)$/i.test(e.target.tagName) && e.target !== pick) return; const f = [...(e.clipboardData?.files || [])]; if (f.length) add(f); };
  for (const t of ['dragover', 'dragleave', 'drop']) document.addEventListener(t, onDrop);
  document.addEventListener('paste', onPaste);
  root.append(h('div', { class: 'filetool' }, pick, drop, list, opts.children.length ? opts : null, h('div', { class: 'row' }, goBtn, stop, bar), st.el, out,
    h('p', { class: 'private' }, 'Your files stay on this device. Nothing is uploaded.')));
  sync(); draw();
  return () => { job?.abort(); urls.forEach(URL.revokeObjectURL); for (const t of ['dragover', 'dragleave', 'drop']) document.removeEventListener(t, onDrop); document.removeEventListener('paste', onPaste); };
}
