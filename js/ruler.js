/* The ruler across the front page: inches above, centimetres below, one pointer, and a racing car that drives with it.
   It is much longer than the screen. Holding the pointer near an edge slides the ruler along, faster the longer you hold. */
import { h } from './ui.js';

const wheel = (x, r) => `<g class="wheel"><circle cx="${x}" cy="${138 - r}" r="${r}" fill="#17150f"/><circle cx="${x}" cy="${138 - r}" r="${r * 0.72}" fill="none" stroke="#ffd21f" stroke-width="3.5" stroke-dasharray="${r * 1.7} ${r * 0.56}"/><circle cx="${x}" cy="${138 - r}" r="${r * 0.46}" fill="#fff"/><path d="${[0, 1, 2].map((i) => { const a = i * Math.PI / 3, c = Math.cos(a) * r * 0.46, s = Math.sin(a) * r * 0.46; return `M${x - c} ${138 - r - s}L${x + c} ${138 - r + s}`; }).join('')}" stroke="#17150f" stroke-width="5"/></g>`;
const CAR = `<svg viewBox="0 0 570 140" aria-hidden="true">
<path d="M74 60L104 92M52 66L84 100" stroke="#17150f" stroke-width="7"/><path d="M10 22H74L80 70H30Q16 70 14 56Z" fill="#17150f"/><path d="M18 34H76" stroke="#ffd21f" stroke-width="5"/>
<path d="M120 116H452L440 129H132Z" fill="#17150f"/>
<path d="M72 88L148 76C186 46 222 24 262 20H280Q287 21 289 30L294 58L352 62C414 68 484 84 542 108Q548 114 540 117H410L388 120H120L74 108Z" fill="#c0261a"/>
<path d="M150 77C188 50 224 32 262 29L268 44C230 48 196 62 172 80Z" fill="#ffd21f"/><path d="M269 26H280L284 42H273Z" fill="#17150f"/>
<path d="M186 120C196 92 224 82 262 82H342Q352 83 349 92L340 112Q336 120 326 120Z" fill="#96190f"/><path d="M330 86H346L338 108H324Z" fill="#17150f"/>
<path d="M294 62L298 56H350L362 64Z" fill="#17150f"/><path d="M304 58V46A17 17 0 0 1 338 44L339 58Z" fill="#ffd21f"/><path d="M321 40H338L339 50H323Z" fill="#17150f"/>
<path d="M290 40C316 24 344 34 374 66" fill="none" stroke="#17150f" stroke-width="6" stroke-linecap="round"/>
<path d="M372 78L424 98M376 104L424 104" stroke="#17150f" stroke-width="5"/>
<path d="M482 116H562V128H470Z" fill="#17150f"/><path d="M526 98H556Q564 98 564 106V130H520Z" fill="#17150f"/><path d="M530 108H558" stroke="#ffd21f" stroke-width="4"/>
${wheel(104, 41)}${wheel(424, 39)}</svg>`;

export function ruler() {
  const MAX = 500, START = 10, PAD = 20, EDGE = 56, H = 168, SLOW = 900, FAST = 5200; // cm, cm, px, px, px, px per second
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('aria-hidden', 'true');
  const tag = h('output', { class: 'tag' }), needle = h('div', { class: 'needle', 'aria-hidden': 'true' });
  const slider = h('input', { type: 'range', min: 0, max: MAX, step: 0.1, value: calm ? START : 0, 'aria-label': 'Compare centimetres and inches', oninput: () => { stopIntro(); reveal(); show(); } });
  const el = h('div', { class: 'ruler' }, svg, needle, tag, slider), car = h('div', { class: 'car' }), lane = h('div', { class: 'lane', 'aria-hidden': 'true' }, car), both = h('div', { class: 'track' }, lane, el);
  car.innerHTML = `<i class="wind"></i>${CAR}`; const wheels = car.querySelectorAll('.wheel');
  let k = 40, W = 0, off = 0, held = null, grab = 0, since = 0, frame = 0, last = 0, intro = 0, windy = 0, before = null, turned = 0, from = 0, till = -1;
  const pan = (to) => { off = Math.min(Math.max(0, to), Math.max(0, MAX * k + 2 * PAD - W)); };
  const reveal = () => { const x = PAD + slider.value * k; if (x - off < EDGE) pan(x - EDGE); else if (x - off > W - EDGE) pan(x - W + EDGE); };
  function marks() { // only the part near the screen is drawn: all 5 metres at once would be too wide for some browsers
    from = Math.max(0, off - W); till = Math.min(MAX * k + 2 * PAD, off + 2 * W);
    let d = '', t = ''; const s = k * 2.54 / 16, a = Math.max(0, from - PAD), b = Math.min(MAX * k, till - PAD) + 0.01;
    for (let i = Math.ceil(a / k * 10); i * k / 10 <= b; i++) { const x = (PAD + i * k / 10 - from).toFixed(1), l = i % 10 ? (i % 5 ? 14 : 22) : 34; d += `M${x} ${H}v${-l}`; if (i % 10 === 0) t += `<text${i >= 1000 && k < 42 ? ' class="tight"' : ''} x="${x}" y="${H - 42}">${i / 10}</text>`; }
    for (let i = Math.ceil(a / s); i * s <= b; i++) { const x = (PAD + i * s - from).toFixed(1), l = i % 16 ? (i % 8 ? (i % 4 ? 10 : 16) : 24) : 36; d += `M${x} 0v${l}`; if (i % 16 === 0) t += `<text class="inch" x="${x}" y="60">${i / 16}</text>`; }
    svg.setAttribute('viewBox', `0 0 ${till - from} ${H}`); svg.style.width = `${till - from}px`; svg.innerHTML = `<path d="${d}"/>${t}`;
  }
  function drive(cm, x) {
    const w = car.offsetWidth, go = before === null ? 0 : (cm - before) * k; before = cm;
    car.style.transform = `translateX(${Math.min(Math.max(x - w / 2, 6), W - w - 6)}px)`;
    if (!go) return;
    if (Math.abs(go) > 1) car.classList.toggle('back', go < 0);
    turned = (turned + Math.abs(go) / (w * 0.07) * 57.3) % 360; wheels.forEach((g) => { g.style.transform = `rotate(${turned}deg)`; });
    if (Math.abs(go) > 14) { car.classList.add('fast'); clearTimeout(windy); windy = setTimeout(() => car.classList.remove('fast'), 140); }
  }
  function show() {
    const cm = +slider.value, text = `${cm.toFixed(1)} cm = ${(cm / 2.54).toFixed(2)} in`, x = PAD + cm * k - off;
    if (off < from || Math.min(off + W, MAX * k + 2 * PAD) > till) marks();
    tag.textContent = text; slider.setAttribute('aria-valuetext', text);
    svg.style.transform = `translateX(${from - off}px)`;
    needle.style.transform = `translateX(${x}px)`;
    tag.style.transform = `translateX(${Math.min(Math.max(x - tag.offsetWidth / 2, 8), W - tag.offsetWidth - 8)}px)`;
    drive(cm, x);
  }
  function draw() {
    if (!el.clientWidth) return;
    W = el.clientWidth; k = Math.max(34, Math.min(46, W / 28)); pan(off); reveal(); marks(); show();
  }
  const follow = () => { slider.value = (Math.min(Math.max(0, held - grab), W) + off - PAD) / k; show(); };
  function slide(now) { // runs only while the pointer is held
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000), left = EDGE - held, right = held - (W - EDGE); last = now;
    const push = right > 0 ? right : left > 0 ? -left : 0;
    if (push) { since += dt; grab *= 0.85; pan(off + Math.max(-1, Math.min(1, push / EDGE)) * (SLOW + (FAST - SLOW) * Math.min(1, since / 1.6)) * dt); follow(); } else since = 0;
    frame = requestAnimationFrame(slide);
  }
  const at = (e) => { held = Math.min(Math.max(0, e.clientX - el.getBoundingClientRect().left), W); };
  const drop = () => { held = null; cancelAnimationFrame(frame); };
  const stopIntro = () => cancelAnimationFrame(intro);
  both.addEventListener('pointerdown', (e) => {
    if (e.button) return; e.preventDefault(); drop(); stopIntro(); el.classList.add('byhand'); both.setPointerCapture(e.pointerId); slider.focus({ preventScroll: true });
    at(e); grab = car.contains(e.target) ? held - (PAD + slider.value * k - off) : 0; since = 0; follow(); last = performance.now(); frame = requestAnimationFrame(slide);
  });
  both.addEventListener('pointermove', (e) => { if (held !== null) { at(e); follow(); } });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) both.addEventListener(n, drop);
  slider.addEventListener('keydown', () => { stopIntro(); el.classList.remove('byhand'); }); // the focus frame is for keyboard use
  const ro = new ResizeObserver(draw); ro.observe(el); document.fonts?.ready.then(draw);
  if (!calm) { let t0 = 0; const go = (t) => { t0 ||= t; const p = Math.min(1, (t - t0) / 1500); slider.value = START * (1 - (1 - p) ** 3); if (W) { reveal(); show(); } if (p < 1) intro = requestAnimationFrame(go); }; intro = requestAnimationFrame(go); } // drives in once
  return [both, () => { ro.disconnect(); drop(); stopIntro(); clearTimeout(windy); }];
}

/* The heading on the front page: "Convert PDF to Word", then other pairs. Screen readers get one steady sentence. */
const PAIRS = [['PDF', 'Word'], ['HEIC', 'JPG'], ['cm', 'inch'], ['MP4', 'MP3'], ['₹', '$'], ['DWG', 'PDF'], ['kg', 'lb']];
export function heading() {
  const side = (n, cls) => h('span', { class: `flip ${cls}` }, PAIRS.map((p) => h('span', {}, p[n]))), a = side(0, 'have'), b = side(1, 'want');
  const el = h('h1', { tabindex: '-1' }, h('span', { class: 'sr' }, 'Convert anything'), h('span', { class: 'pairs', 'aria-hidden': 'true' }, h('span', { class: 'verb' }, 'Convert'), h('span', { class: 'duo' }, a, h('span', {}, 'to'), b)));
  let i = 0, timer = 0;
  const show = () => { for (const s of [a, b]) [...s.children].forEach((c, n) => c.classList.toggle('on', n === i)); };
  const play = (on) => { clearInterval(timer); timer = on ? setInterval(() => { i = (i + 1) % PAIRS.length; show(); }, 2600) : 0; };
  const pause = h('button', { type: 'button', class: 'pause', onclick: () => { play(!timer); pause.textContent = timer ? 'Pause the heading' : 'Play the heading'; } }, 'Pause the heading');
  show(); const moves = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (moves) { play(true); document.querySelector('footer .band').append(' ', pause); }
  return [el, () => { play(false); pause.remove(); }];
}
