// Card motion: every change on the table is shown as cards flying from where
// they were to where they are now, glowing on the way and for a moment after.
import { cardSVG, backSVG } from './cards.js?v=87';

const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
// Speed settings: animals play shorter than they used to, can be hidden
// (cards still move), and a tap on the table finishes whatever is playing.
export const opts = { noAnimals: false, skip: false };
const A = (ms) => (opts.skip ? 1 : Math.round(ms * (opts.noAnimals ? 0.3 : 0.55))); // animal moves
const W = (ms) => (opts.skip ? 0 : Math.round(ms * (opts.noAnimals ? 0.35 : 0.6))); // pauses in a show
const K = (ms) => (opts.skip ? 1 : ms); // card moves keep their speed
export function skipAll() { if (pending > 0) { opts.skip = true; document.getAnimations && document.getAnimations().forEach((a) => { try { if (a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#fx')) a.finish(); } catch (e) {} }); } }
let layer = null;
function fxLayer() {
  if (!layer) { layer = document.createElement('div'); layer.id = 'fx'; document.body.appendChild(layer); }
  return layer;
}

// Positions of everything a card can move between, keyed by:
// slot id, 'deck', 'discard', 'hand:<pid>' (the player's seat)
export function snapshot(root) {
  const r = {};
  root.querySelectorAll('[data-slot]').forEach((el) => { r[el.dataset.slot] = el.getBoundingClientRect(); });
  root.querySelectorAll('[data-pile]').forEach((el) => { r[el.dataset.pile] = el.getBoundingClientRect(); });
  root.querySelectorAll('[data-hand]').forEach((el) => { r['hand:' + el.dataset.hand] = el.getBoundingClientRect(); });
  return r;
}

const center = (rc) => ({ x: rc.left + rc.width / 2, y: rc.top + rc.height / 2 });

// Fly one card from rect a to rect b. face: card name or null for a back.
// flipTo: card name (or 'back') to switch to half way.
export function fly(a, b, { face = null, flipTo, dur = 560, delay = 0 } = {}) {
  if (!a || !b || reduce) return Promise.resolve();
  const w = Math.max(28, Math.min(80, b.width > b.height ? b.height : b.width) || 60);
  const h = w * 1.4;
  const el = document.createElement('div');
  el.className = 'fly';
  el.style.width = w + 'px';
  el.style.height = h + 'px';
  el.innerHTML = face ? cardSVG(face) : backSVG();
  fxLayer().appendChild(el);
  const ca = center(a), cb = center(b);
  const at = (p, s, r) => `translate(${p.x - w / 2}px, ${p.y - h / 2}px) scale(${s}) rotate(${r}deg)`;
  const mid = { x: (ca.x + cb.x) / 2, y: (ca.y + cb.y) / 2 - 30 };
  const anim = el.animate([
    { transform: at(ca, 0.9, 0), opacity: 0.2 },
    { transform: at(mid, 1.25, (cb.x - ca.x) > 0 ? 10 : -10), opacity: 1, offset: 0.5 },
    { transform: at(cb, 1, 0), opacity: 1 },
  ], { duration: K(dur), delay: K(delay), easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'both' });
  if (flipTo !== undefined) setTimeout(() => { el.innerHTML = flipTo === 'back' || !flipTo ? backSVG() : cardSVG(flipTo); }, K(delay) + K(dur) / 2);
  return anim.finished.catch(() => {}).then(() => el.remove());
}

// A card everyone should see: it grows face-up where it is, travels face-up
// to its new slot, settles, then turns face-down.
export function flyShow(a, b, face, { dur = 1500 } = {}) {
  if (!a || !b || reduce) return Promise.resolve();
  const w = Math.max(28, Math.min(80, b.width > b.height ? b.height : b.width) || 60);
  const h = w * 1.4;
  const el = document.createElement('div');
  el.className = 'fly show';
  el.style.width = w + 'px';
  el.style.height = h + 'px';
  el.innerHTML = cardSVG(face);
  fxLayer().appendChild(el);
  const ca = center(a), cb = center(b);
  const at = (p, sc) => `translate(${p.x - w / 2}px, ${p.y - h / 2}px) scale(${sc})`;
  const anim = el.animate([
    { transform: at(ca, 1), offset: 0 },
    { transform: at(ca, 1.6), offset: 0.2 },
    { transform: at(ca, 1.6), offset: 0.32 },
    { transform: at(cb, 1.35), offset: 0.72 },
    { transform: at(cb, 1), offset: 0.82 },
    { transform: at(cb, 1) + ' scaleX(0)', offset: 0.91 },
    { transform: at(cb, 1), offset: 1 },
  ], { duration: K(dur), easing: 'ease-in-out', fill: 'both' });
  setTimeout(() => { el.innerHTML = backSVG(); }, K(dur) * 0.91);
  return anim.finished.catch(() => {}).then(() => el.remove());
}

export function popCommand(name) {
  if (reduce) return Promise.resolve();
  const el = document.createElement('div');
  el.className = 'cmd-pop';
  el.innerHTML = cardSVG(name);
  fxLayer().appendChild(el);
  return new Promise((res) => setTimeout(() => { el.remove(); res(); }, W(1100)));
}

export const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? 0 : W(ms)));

// Sequential queue so several moves in a row are each visible.
let chain = Promise.resolve();
let pending = 0;
export function enqueue(fn) {
  pending++;
  chain = chain.then(fn).catch((e) => console.error(e)).then(() => { pending--; if (!pending) opts.skip = false; });
  return chain;
}
export const busy = () => pending > 0;

// Big center announcement: the card, who played it on whom, and what it does.
export function announce({ html, title, desc, hot, cc }) {
  const el = document.createElement('div');
  el.className = 'announce' + (hot ? ' hot' : '');
  if (cc) el.style.setProperty('--cc', cc);
  el.innerHTML = `<div class="a-card">${html}</div><div class="a-title"></div><div class="a-desc"></div>`;
  el.querySelector('.a-title').textContent = title;
  el.querySelector('.a-desc').textContent = desc;
  fxLayer().appendChild(el);
  const ms = /[?&]fast/.test(location.search) ? 300 : opts.skip ? 0 : opts.noAnimals ? 1400 : 1800; // tests run fast
  return new Promise((res) => setTimeout(() => { el.classList.add('out'); setTimeout(() => { el.remove(); res(); }, 250); }, ms));
}

// A banana thrown from one player's picture into another's face: it spins
// along an arc, squashes on impact and leaves a splat for a moment.
export function bananaThrow(fromEl, toEl, { onHit } = {}) {
  if (!fromEl || !toEl) return;
  const a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  const bx = b.left + b.width / 2, by = b.top + b.height / 2;
  const size = Math.max(44, Math.min(70, b.width * 1.1));
  const el = document.createElement('img');
  el.src = 'cards/banana-throw.webp';
  el.className = 'ban-fly';
  el.style.width = size + 'px';
  fxLayer().appendChild(el);
  const dur = reduce ? 10 : 750;
  const lift = Math.min(160, Math.hypot(bx - ax, by - ay) * 0.45);
  const frames = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = ax + (bx - ax) * t, y = ay + (by - ay) * t - lift * 4 * t * (1 - t);
    const sc = 0.7 + 0.5 * Math.sin(Math.PI * t) + 0.2 * t;
    frames.push({ transform: `translate(${x - size / 2}px, ${y - size / 2}px) rotate(${t * 720}deg) scale(${sc})`, offset: t });
  }
  el.animate(frames, { duration: dur, easing: 'cubic-bezier(.35,.1,.6,1)', fill: 'forwards' }).finished.catch(() => {}).then(() => {
    // squash on the face
    el.animate([
      { transform: `translate(${bx - size / 2}px, ${by - size / 2}px) rotate(20deg) scale(1.1)` },
      { transform: `translate(${bx - size / 2}px, ${by - size / 2 + size * 0.15}px) rotate(20deg) scale(1.7, .45)`, offset: 0.25 },
      { transform: `translate(${bx - size / 2}px, ${by - size / 2 + size * 0.3}px) rotate(20deg) scale(1.6, .35)`, opacity: 1, offset: 0.8 },
      { transform: `translate(${bx - size / 2}px, ${by - size / 2 + size * 0.6}px) rotate(20deg) scale(1.5, .3)`, opacity: 0 },
    ], { duration: 1700, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {}).then(() => el.remove());
    const sp = document.createElement('div');
    sp.className = 'ban-splat';
    const w = Math.max(b.width, 40) * 1.25;
    sp.style.cssText = `left:${bx - w / 2}px;top:${by - w / 2}px;width:${w}px;height:${w}px`;
    sp.innerHTML = `<svg viewBox="0 0 100 100"><path d="M50 14c7 0 9 9 15 9 6 0 11-6 15-2 4 5-3 10 0 15 3 6 12 6 12 13 0 6-9 6-10 12-1 7 7 13 2 18-5 4-11-3-17 0-6 3-6 12-14 12-7 0-8-9-14-11-6-2-13 4-17-1-4-6 3-11 1-17-2-6-12-8-12-14 0-7 10-6 12-12 2-7-5-13 0-17 5-4 11 3 16 0 5-4 4-15 11-15z" fill="#ffe79a" stroke="#c99a1b" stroke-width="2"/><circle cx="18" cy="20" r="4" fill="#ffe79a"/><circle cx="86" cy="84" r="5" fill="#ffe79a"/><circle cx="12" cy="74" r="3" fill="#ffe79a"/><path d="M40 70c0 8 3 18 6 22" stroke="#ffe79a" stroke-width="6" stroke-linecap="round"/></svg>`;
    fxLayer().appendChild(sp);
    sp.animate([{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: 0.12 }, { transform: 'scale(1)', opacity: 1, offset: 0.2 }, { transform: 'scale(1) translateY(6px)', opacity: 1, offset: 0.8 }, { transform: 'scale(1) translateY(14px)', opacity: 0 }], { duration: 2000, fill: 'forwards' }).finished.catch(() => {}).then(() => sp.remove());
    toEl.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-5px) rotate(-6deg)' }, { transform: 'translateX(5px) rotate(5deg)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 400 });
    if (onHit) onHit();
  });
}

// A command card that everyone should follow: it rises from the floor, grows
// with its name under it, then flies to whoever it is played on.
export function cmdFly(fromEl, toEls, face, label, { hot = false } = {}) {
  if (!fromEl || reduce) return wait(reduce ? 400 : 0);
  const a = fromEl.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  const w = 64, h = w * 1.4;
  const targets = (toEls || []).filter(Boolean);
  const mk = () => {
    const el = document.createElement('div');
    el.className = 'cmdfly' + (hot ? ' hot' : '');
    el.style.width = w + 'px'; el.style.height = h + 'px';
    el.innerHTML = cardSVG(face) + (label ? `<span class="cf-lbl">${label}</span>` : '');
    fxLayer().appendChild(el);
    return el;
  };
  const at = (x, y, sc) => `translate(${x - w / 2}px, ${y - h / 2}px) scale(${sc})`;
  const cx = window.innerWidth / 2, cy = Math.min(window.innerHeight * 0.42, ay);
  const runs = (targets.length ? targets : [null]).map((t) => {
    const el = mk();
    const frames = [{ transform: at(ax, ay, 0.8), opacity: 0.6, offset: 0 }, { transform: at(cx, cy, 1.7), opacity: 1, offset: 0.25 }, { transform: at(cx, cy, 1.7), opacity: 1, offset: 0.55 }];
    if (t) {
      const b = t.getBoundingClientRect();
      const bx = b.left + b.width / 2, by = b.top + b.height / 2;
      frames.push({ transform: at(bx, by, 0.9), opacity: 1, offset: 0.88 }, { transform: at(bx, by, 0.5), opacity: 0, offset: 1 });
    } else frames.push({ transform: at(cx, cy, 1.4), opacity: 0, offset: 1 });
    return el.animate(frames, { duration: W(1500), easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => {}).then(() => {
      el.remove();
      if (t) t.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 350 });
    });
  });
  return Promise.all(runs);
}

// ---------------------------------------------------------------- characters
// Each command has a character that jumps out of its card and does the job.
export const CHAR = { buzz: 'bee', choose: 'wizard', clear: 'trash', copy: 'parrot', curse: 'mummy', extra: 'octopus', freeze: 'penguin', golden: 'gold1', guard: 'gorilla1', plus: 'elephant1', swap: 'monkeyHappy', tornado: 'tornado-anim' };
const cRect = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
export function sprite(name, size = 74) {
  const el = document.createElement('img');
  el.src = `cards/chars/${name}.webp`; el.className = 'chr'; el.alt = '';
  el.style.height = size + 'px';
  if (opts.noAnimals) el.style.visibility = 'hidden';
  fxLayer().appendChild(el);
  return el;
}
// A mirrored sprite (data-flip="1") is flipped inside its own transform, so it stays where it is.
const put = (el, x, y, extra = '') => `translate(${x}px, ${y}px) translate(-50%, -50%) ${el && el.dataset && el.dataset.flip === '1' ? 'scaleX(-1) ' : ''}${extra}`;
// A character walks/flies from point a to point b (centres).
export function move(el, a, b, dur = 500, { lift = 30, ease = 'ease-in-out', from = '', to = '' } = {}) {
  if (reduce) return Promise.resolve();
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - lift };
  return el.animate([{ transform: put(el, a.x, a.y, from) }, { transform: put(el, mid.x, mid.y, to || from) }, { transform: put(el, b.x, b.y, to) }],
    { duration: A(dur), easing: ease, fill: 'forwards' }).finished.catch(() => {});
}
export function pop(el, at) {
  el.style.transform = put(el, at.x, at.y);
  return el.animate([{ transform: put(el, at.x, at.y, 'scale(0)') }, { transform: put(el, at.x, at.y, 'scale(1.15)'), offset: 0.7 }, { transform: put(el, at.x, at.y, 'scale(1)') }], { duration: 240, fill: 'forwards' }).finished.catch(() => {});
}
export function vanish(el, at) {
  return el.animate([{ transform: put(el, at.x, at.y, 'scale(1)'), opacity: 1 }, { transform: put(el, at.x, at.y, 'scale(.3)'), opacity: 0 }], { duration: A(200), fill: 'forwards' }).finished.catch(() => {}).then(() => el.remove());
}
export function shakeScreen() {
  const a = document.getElementById('app');
  if (a && !reduce) a.animate([{ translate: '0 0' }, { translate: '-6px 3px' }, { translate: '5px -3px' }, { translate: '-3px 2px' }, { translate: '0 0' }], { duration: 260 });
}
export function puffs(at, n = 6, color) {
  for (let i = 0; i < n; i++) {
    const p = document.createElement('div'); p.className = 'chr-puff'; if (color) p.style.background = color;
    fxLayer().appendChild(p);
    const dx = (Math.random() - 0.5) * 60, dy = -20 - Math.random() * 30;
    p.animate([{ transform: put(p, at.x, at.y, 'scale(.3)'), opacity: 0.9 }, { transform: put(p, at.x + dx, at.y + dy, 'scale(1.6)'), opacity: 0 }], { duration: 520, fill: 'forwards' }).finished.catch(() => {}).then(() => p.remove());
  }
}
export function sparks(at, n = 10, r = 40) {
  for (let i = 0; i < n; i++) {
    const p = document.createElement('div'); p.className = 'chr-spark'; fxLayer().appendChild(p);
    const a = (Math.PI * 2 * i) / n;
    p.animate([{ transform: put(p, at.x, at.y), opacity: 1 }, { transform: put(p, at.x + Math.cos(a) * r, at.y + Math.sin(a) * r, 'scale(.2)'), opacity: 0 }], { duration: 450, fill: 'forwards' }).finished.catch(() => {}).then(() => p.remove());
  }
}
export function rectCenter(r) { return r ? cRect(r) : null; }
// Two pictures swapped back and forth (golden monkey's glasses).
export function flicker(el, a, b, ms = 260) { let f = 0; return setInterval(() => { f ^= 1; el.src = `cards/chars/${f ? b : a}.webp`; }, ms); }

// The command card rises from the floor and grows in the middle; then its
// character jumps out and goes to whoever the command is played on.
export function charFly(fromEl, toEls, face, label, { hot = false, char, size = 76, onArrive } = {}) {
  if (!fromEl || reduce) return wait(reduce ? 400 : 0);
  const a = fromEl.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  const w = 64, h = w * 1.4;
  const cx = window.innerWidth / 2, cy = Math.min(window.innerHeight * 0.42, ay);
  const card = document.createElement('div');
  card.className = 'cmdfly' + (hot ? ' hot' : '');
  card.style.width = w + 'px'; card.style.height = h + 'px';
  card.innerHTML = cardSVG(face) + (label ? `<span class="cf-lbl">${label}</span>` : '');
  fxLayer().appendChild(card);
  const at = (x, y, sc) => `translate(${x - w / 2}px, ${y - h / 2}px) scale(${sc})`;
  const grow = card.animate([{ transform: at(ax, ay, 0.8), opacity: 0.6 }, { transform: at(cx, cy, 1.7), opacity: 1, offset: 0.45 }, { transform: at(cx, cy, 1.7), opacity: 1 }], { duration: W(650), easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {});
  return grow.then(async () => {
    const targets = (toEls || []).filter(Boolean);
    card.animate([{ opacity: 1 }, { opacity: 0, transform: at(cx, cy, 1.2) }], { duration: 260, fill: 'forwards' }).finished.catch(() => {}).then(() => card.remove());
    const runs = (targets.length ? targets : [null]).map(async (t) => {
      const s = sprite(char, size);
      const c0 = { x: cx, y: cy };
      await pop(s, c0);
      if (!t) { await wait(250); return vanish(s, c0); }
      const b = cRect(t.getBoundingClientRect());
      const end = { x: b.x, y: b.y - size * 0.35 };
      await move(s, c0, end, 520, { lift: 40 });
      t.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 350 });
      if (onArrive) await onArrive(s, end, t);
      return vanish(s, end);
    });
    await Promise.all(runs);
  });
}

// Ring around a slot for a few seconds so everyone sees which one it was.
export function mark(r, ms = 2500) {
  if (!r) return;
  const m = document.createElement('div'); m.className = 'chr-mark';
  Object.assign(m.style, { left: r.left - 6 + 'px', top: r.top - 6 + 'px', width: r.width + 12 + 'px', height: r.height + 12 + 'px' });
  fxLayer().appendChild(m);
  m.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: ms }).finished.catch(() => {}).then(() => m.remove());
}

// A character carries a card from rect a to rect b. The card hangs right under
// it the whole way and both sway left and right together.
export function carry(spr, a, b, { face = null, flipTo, dur = 1100, lift = 50, wiggle = 12, waves = 3, hold = 0.5 } = {}) {
  if (!a || !b || reduce) return Promise.resolve();
  const w = Math.max(28, Math.min(80, b.width > b.height ? b.height : b.width) || 60), h = w * 1.4;
  const el = document.createElement('div');
  el.className = 'fly';
  el.style.width = w + 'px'; el.style.height = h + 'px';
  el.innerHTML = face ? cardSVG(face) : backSVG();
  fxLayer().appendChild(el);
  const sh = parseFloat(spr.style.height) || 80;
  const ca = center(a), cb = center(b), N = 30, cf = [], sf = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2, env = Math.sin(Math.PI * t);
    const x = ca.x + (cb.x - ca.x) * e + Math.sin(t * Math.PI * 2 * waves) * wiggle * env;
    const y = ca.y + (cb.y - ca.y) * e - lift * env;
    const rot = Math.cos(t * Math.PI * 2 * waves) * 9 * env;
    cf.push({ transform: `translate(${x - w / 2}px, ${y - h / 2}px) scale(${1 + 0.15 * env}) rotate(${rot * 0.6}deg)`, offset: t });
    sf.push({ transform: put(spr, x, y - h * (1 + 0.15 * env) * 0.5 - sh * hold * 0.5, `rotate(${rot}deg)`), offset: t });
  }
  const o = { duration: A(dur), easing: 'linear', fill: 'forwards' };
  const p1 = el.animate(cf, o).finished.catch(() => {});
  spr.animate(sf, o);
  if (flipTo !== undefined) setTimeout(() => { el.innerHTML = flipTo === 'back' || !flipTo ? backSVG() : cardSVG(flipTo); }, A(dur));
  return p1.then(() => wait(flipTo !== undefined ? 160 : 0)).then(() => el.remove());
}
// Where a character carrying a card stands over rect at (card sized for rect b).
export function carryEnd(spr, at, b = at) {
  const w = Math.max(28, Math.min(80, b.width > b.height ? b.height : b.width) || 60), h = w * 1.4, c = center(at);
  return { x: c.x, y: c.y - h * 0.5 - (parseFloat(spr.style.height) || 80) * 0.25 };
}
// Glowing eyes over a sprite: two hot spots that brighten and fade.
export function eyes(spr, pts, rel, times = 4) {
  if (reduce) return Promise.resolve();
  const r = spr.getBoundingClientRect();
  const ps = pts.map(([fx, fy]) => {
    const d = document.createElement('div'); d.className = 'chr-eye';
    const s = r.width * rel;
    Object.assign(d.style, { width: s + 'px', height: s + 'px', left: r.left + r.width * fx - s / 2 + 'px', top: r.top + r.height * fy - s / 2 + 'px' });
    fxLayer().appendChild(d);
    const kf = [];
    for (let i = 0; i < times; i++) kf.push({ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1.25)' });
    kf.push({ opacity: 0, transform: 'scale(.6)' });
    return d.animate(kf, { duration: A(times * 420), easing: 'ease-in-out' }).finished.catch(() => {}).then(() => d.remove());
  });
  return Promise.all(ps);
}

// A card shown face-up, a bit bigger, right where it lies; dissolve() turns it to dust.
export function showAt(r, face, sc = 1.3) {
  const w = Math.max(28, Math.min(80, r.width > r.height ? r.height : r.width) || 60), h = w * 1.4, c = center(r);
  const el = document.createElement('div');
  el.className = 'fly show';
  el.style.width = w + 'px'; el.style.height = h + 'px';
  el.innerHTML = cardSVG(face);
  fxLayer().appendChild(el);
  const T = (k) => `translate(${c.x - w / 2}px, ${c.y - h / 2}px) scale(${k})`;
  el.animate([{ transform: T(1), opacity: 0.4 }, { transform: T(sc), opacity: 1 }], { duration: 280, easing: 'ease-out', fill: 'forwards' });
  return {
    dissolve: () => el.animate([
      { transform: T(sc), opacity: 1, filter: 'none' },
      { transform: T(sc * 1.05), opacity: 0.85, filter: 'sepia(1) brightness(1.25) blur(1px)', offset: 0.35 },
      { transform: T(sc * 0.55) + ' rotate(10deg)', opacity: 0, filter: 'sepia(1) blur(7px)' },
    ], { duration: W(700), easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {}).then(() => el.remove()),
  };
}
export const place = put;
// A character walks on its feet from a to b: small steady steps, bobbing as it goes.
export function walk(el, a, b, dur = 1000, { step = 7, steps } = {}) {
  if (reduce) return Promise.resolve();
  const dist = Math.hypot(b.x - a.x, b.y - a.y), n = steps || Math.max(3, Math.round(dist / 28)), N = n * 4, kf = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, bob = -Math.abs(Math.sin(t * Math.PI * n)) * step;
    kf.push({ transform: put(el, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + bob, `rotate(${Math.sin(t * Math.PI * n * 2) * 4}deg)`) });
  }
  return el.animate(kf, { duration: A(dur), easing: 'linear', fill: 'forwards' }).finished.catch(() => {});
}
